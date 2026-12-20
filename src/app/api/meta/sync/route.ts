import {
  MAX_ATTEMPTS,
  buildSendBody,
  isTransientStatus,
  matchFormLeads,
  parseSendResponse,
  planEnqueue,
  withinWindow,
  type FormLeadLite,
  type MetaEventName,
  type MetaSettings,
  type SendableEvent,
} from '@/lib/meta-capi';
import { hasApiKey, missingKeyResponse, zernioFetch } from '@/lib/server/zernio';
import { createClient } from '@/lib/supabase/server';

const DAY = 86_400_000;
/** Leads do CRM olhados para achar o Lead ID, e quanto do passado da Zernio é lido. */
const MATCH_LOOKBACK_DAYS = 30;
const MAX_FORM_PAGES = 8;
const FORM_PAGE = 100;
/** Eventos por envio (a Meta aceita até 1.000 por lote). */
const SEND_BATCH = 200;
const CONCURRENCY = 8;

type Db = Awaited<ReturnType<typeof createClient>>;

interface QueueRow {
  id: number;
  lead_id: string;
  event_name: MetaEventName;
  event_id: string;
  event_time: string;
  value: number | null;
  attempts: number;
  leads: { meta_lead_id: string | null; meta_lead_created_at: string | null } | { meta_lead_id: string | null; meta_lead_created_at: string | null }[] | null;
}

interface ZernioFormLead {
  leadgenId?: string;
  createdTime?: string;
  fields?: Record<string, unknown>;
}

async function inChunks<T>(items: T[], size: number, fn: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

function phoneOf(f: ZernioFormLead): string | null {
  const v = f.fields?.phone_number ?? f.fields?.phone;
  return typeof v === 'string' ? v : null;
}

/** 1) Liga os leads do CRM ao Lead ID da Meta (formulário do anúncio), pelo telefone. */
async function matchLeadIds(db: Db, now: Date): Promise<number> {
  const { data: claimed } = await db.rpc('meta_claim_match', { p_min_seconds: 120 });
  if (claimed !== true) return 0;

  const since = new Date(now.getTime() - MATCH_LOOKBACK_DAYS * DAY).toISOString();
  const { data: open, error } = await db
    .from('leads')
    .select('id, phone, created_at')
    .is('meta_lead_id', null)
    .not('phone', 'is', null)
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error || !open || open.length === 0) return 0;

  const oldest = Date.parse(open[0].created_at as string);
  const sinceUnix = Math.floor((oldest - 2 * DAY) / 1000);
  const forms: FormLeadLite[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_FORM_PAGES; page++) {
    const params = new URLSearchParams({ platform: 'meta', limit: String(FORM_PAGE), since: String(sinceUnix) });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`/v1/ads/leads?${params}`);
    if (!res.ok) break;
    const body = (await res.json()) as {
      leads?: ZernioFormLead[];
      pagination?: { hasMore?: boolean; cursor?: string | null };
    };
    for (const f of body.leads ?? []) {
      if (f.leadgenId && f.createdTime) {
        forms.push({ leadgenId: f.leadgenId, createdTime: f.createdTime, phone: phoneOf(f) });
      }
    }
    cursor = body.pagination?.cursor ?? null;
    if (!body.pagination?.hasMore || !cursor) break;
  }
  if (forms.length === 0) return 0;

  const matches = matchFormLeads(
    open.map((l) => ({ id: l.id as string, phone: l.phone as string | null, created_at: l.created_at as string })),
    forms,
  );
  let done = 0;
  await inChunks(matches, CONCURRENCY, async (m) => {
    const { error: upErr } = await db
      .from('leads')
      .update({ meta_lead_id: m.metaLeadId, meta_lead_created_at: m.metaLeadCreatedAt })
      .eq('id', m.leadId)
      .is('meta_lead_id', null);
    if (!upErr) done++;
  });
  return done;
}

/** 2) Põe na fila os eventos das etapas ligadas à Meta que ainda não estão lá. */
async function enqueue(db: Db, isTest: boolean, now: Date): Promise<number> {
  const { data: stages } = await db.from('pipeline_stages').select('id, meta_event').not('meta_event', 'is', null);
  const stageEvents = new Map<string, MetaEventName>();
  for (const s of stages ?? []) stageEvents.set(s.id as string, s.meta_event as MetaEventName);
  if (stageEvents.size === 0) return 0;
  const stageIds = [...stageEvents.keys()];

  const since = new Date(now.getTime() - 7 * DAY).toISOString();
  const { data: moves } = await db
    .from('lead_events')
    .select('lead_id, to_stage_id, created_at')
    .eq('kind', 'stage_change')
    .in('to_stage_id', stageIds)
    .gte('created_at', since)
    .limit(2000);

  const leadCols = 'id, stage_id, stage_changed_at, deal_value, meta_lead_id';
  const { data: inStage } = await db.from('leads').select(leadCols).not('meta_lead_id', 'is', null).in('stage_id', stageIds).limit(2000);
  const movedIds = [...new Set((moves ?? []).map((m) => m.lead_id as string))];
  const { data: moved } = movedIds.length
    ? await db.from('leads').select(leadCols).not('meta_lead_id', 'is', null).in('id', movedIds)
    : { data: [] };
  const byId = new Map<string, Record<string, unknown>>();
  for (const l of [...(inStage ?? []), ...(moved ?? [])]) byId.set(l.id as string, l);
  const leads = [...byId.values()];
  if (leads.length === 0) return 0;

  const { data: existingRows } = await db
    .from('meta_events')
    .select('lead_id, event_name')
    .eq('is_test', isTest)
    .in('lead_id', leads.map((l) => l.id as string));
  const existing = new Set((existingRows ?? []).map((r) => `${r.lead_id}|${r.event_name}`));

  const planned = planEnqueue(
    leads.map((l) => ({
      id: l.id as string,
      stage_id: l.stage_id as string,
      stage_changed_at: l.stage_changed_at as string,
      deal_value: l.deal_value == null ? null : Number(l.deal_value),
      meta_lead_id: l.meta_lead_id as string | null,
    })),
    stageEvents,
    (moves ?? []).map((m) => ({
      lead_id: m.lead_id as string,
      to_stage_id: m.to_stage_id as string,
      created_at: m.created_at as string,
    })),
    existing,
    isTest,
    now,
  );
  if (planned.length === 0) return 0;
  const { error } = await db
    .from('meta_events')
    .upsert(
      planned.map((p) => ({ ...p, status: 'pending' })),
      { onConflict: 'lead_id,event_name,is_test', ignoreDuplicates: true },
    );
  return error ? 0 : planned.length;
}

interface SendTotals {
  sent: number;
  failed: number;
  retry: number;
  expired: number;
}

async function markRows(
  db: Db,
  rows: QueueRow[],
  outcome: ReturnType<typeof parseSendResponse>,
  now: Date,
  totals: SendTotals,
) {
  const byEventId = new Map(rows.map((r) => [r.event_id, r]));
  const at = now.toISOString();
  const sentIds = outcome.sent.map((id) => byEventId.get(id)?.id).filter((x): x is number => x != null);
  if (sentIds.length > 0) {
    await db.from('meta_events').update({ status: 'sent', error: null, sent_at: at, updated_at: at }).in('id', sentIds);
    totals.sent += sentIds.length;
  }
  const settle = async (list: { eventId: string; message: string }[], final: boolean) => {
    await inChunks(list, CONCURRENCY, async ({ eventId, message }) => {
      const row = byEventId.get(eventId);
      if (!row) return;
      const attempts = row.attempts + 1;
      const giveUp = final || attempts >= MAX_ATTEMPTS;
      await db
        .from('meta_events')
        .update({ status: giveUp ? 'failed' : 'pending', attempts, error: message.slice(0, 300), updated_at: at })
        .eq('id', row.id);
      if (giveUp) totals.failed++;
      else totals.retry++;
    });
  };
  await settle(outcome.failed, true);
  await settle(outcome.retry, false);
}

async function sendBatch(db: Db, settings: MetaSettings, rows: QueueRow[], now: Date, totals: SendTotals) {
  if (rows.length === 0) return;
  const events: SendableEvent[] = rows.map((r) => {
    const lead = Array.isArray(r.leads) ? r.leads[0] : r.leads;
    return {
      event_name: r.event_name,
      event_id: r.event_id,
      event_time: r.event_time,
      value: r.value == null ? null : Number(r.value),
      meta_lead_id: lead?.meta_lead_id ?? '',
      lead_created_at: lead?.meta_lead_created_at ?? null,
    };
  });
  const eventIds = rows.map((r) => r.event_id);
  const res = await zernioFetch('/v1/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(buildSendBody(settings, events, now)),
  });
  if (!res.ok) {
    let message = `Zernio respondeu ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      message = body.error ?? body.message ?? message;
    } catch {
      // Mantém a mensagem com o código.
    }
    const list = eventIds.map((eventId) => ({ eventId, message }));
    await markRows(
      db,
      rows,
      isTransientStatus(res.status) ? { sent: [], failed: [], retry: list } : { sent: [], failed: list, retry: [] },
      now,
      totals,
    );
    return;
  }
  await markRows(db, rows, parseSendResponse(await res.json(), eventIds), now, totals);
}

/** 3) Envia o que está na fila: primeiro as qualificações, depois as compras. */
async function flush(db: Db, settings: MetaSettings, isTest: boolean, now: Date): Promise<SendTotals> {
  const totals: SendTotals = { sent: 0, failed: 0, retry: 0, expired: 0 };
  const { data } = await db
    .from('meta_events')
    .select('id, lead_id, event_name, event_id, event_time, value, attempts, leads(meta_lead_id, meta_lead_created_at)')
    .eq('is_test', isTest)
    .eq('status', 'pending')
    .order('event_time', { ascending: true })
    .limit(SEND_BATCH * 2);
  const queue = (data ?? []) as unknown as QueueRow[];

  const stale = queue.filter((r) => !withinWindow(r.event_time, now));
  if (stale.length > 0) {
    await db
      .from('meta_events')
      .update({ status: 'expired', error: 'Passou de 7 dias: a Meta não aceita mais', updated_at: now.toISOString() })
      .in('id', stale.map((r) => r.id));
    totals.expired = stale.length;
  }
  const fresh = queue.filter((r) => withinWindow(r.event_time, now));

  await sendBatch(db, settings, fresh.filter((r) => r.event_name === 'QualifiedLead').slice(0, SEND_BATCH), now, totals);

  // Compra só vai depois da qualificação do mesmo lead (a Meta pede as etapas na ordem).
  const purchases = fresh.filter((r) => r.event_name === 'Purchase');
  if (purchases.length > 0) {
    const { data: qualified } = await db
      .from('meta_events')
      .select('lead_id, status')
      .eq('is_test', isTest)
      .eq('event_name', 'QualifiedLead')
      .in('lead_id', purchases.map((r) => r.lead_id));
    const blocked = new Set((qualified ?? []).filter((q) => q.status !== 'sent').map((q) => q.lead_id as string));
    await sendBatch(db, settings, purchases.filter((r) => !blocked.has(r.lead_id)).slice(0, SEND_BATCH), now, totals);
  }
  return totals;
}

/**
 * Sincroniza com a Meta pela Zernio: acha o Lead ID, põe na fila e envia.
 * Nada acontece enquanto a integração estiver desligada em Integrações. Com código de teste, os
 * eventos vão só para a aba "Eventos de teste" da Meta e não contam.
 */
export async function POST() {
  if (!hasApiKey()) return missingKeyResponse();
  const db = await createClient();

  const { data: row, error } = await db.from('meta_settings').select('*').eq('id', true).maybeSingle();
  if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });
  const settings = row as MetaSettings | null;
  if (!settings?.enabled) return Response.json({ skipped: 'disabled' });

  const now = new Date();
  const isTest = Boolean(settings.test_code);
  try {
    const matched = await matchLeadIds(db, now);
    const queued = await enqueue(db, isTest, now);
    const totals = await flush(db, settings, isTest, now);
    return Response.json({ test: isTest, matched, queued, ...totals });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Falha ao sincronizar com a Meta', code: 'meta_sync_failed' },
      { status: 502 },
    );
  }
}

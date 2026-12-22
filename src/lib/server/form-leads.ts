import { planFormImport, readFormLead, type ExistingLead, type ZernioFormLead } from '@/lib/form-leads';
import type { createClient } from '@/lib/supabase/server';
import { zernioFetch } from './zernio';

type Db = Awaited<ReturnType<typeof createClient>>;

const DAY = 86_400_000;
/** Quanto do passado dos formulários é lido a cada rodada. */
const LOOKBACK_DAYS = 14;
const MAX_PAGES = 8;
const PAGE = 100;
/** Mínimo entre duas leituras dos formulários (vale para todas as abas abertas). */
const MIN_GAP_SECONDS = 60;
const CONCURRENCY = 5;

export interface FormImportResult {
  created: number;
  linked: number;
  /** Leitura pulada porque a anterior foi há menos de um minuto. */
  skipped?: 'recent';
}

async function inChunks<T>(items: T[], size: number, fn: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

async function readForms(now: Date): Promise<ZernioFormLead[]> {
  const since = Math.floor((now.getTime() - LOOKBACK_DAYS * DAY) / 1000);
  const forms: ZernioFormLead[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ platform: 'meta', limit: String(PAGE), since: String(since) });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`/v1/ads/leads?${params}`);
    if (!res.ok) {
      if (page === 0) throw new Error(`Zernio respondeu ${res.status} ao ler os formulários`);
      break;
    }
    const body = (await res.json()) as {
      leads?: ZernioFormLead[];
      pagination?: { hasMore?: boolean; cursor?: string | null };
    };
    forms.push(...(body.leads ?? []));
    cursor = body.pagination?.cursor ?? null;
    if (!body.pagination?.hasMore || !cursor) break;
  }
  return forms;
}

/** Telefones de leads excluídos de propósito (tabela lead_blocklist) e quando foram excluídos. */
export async function readBlocklist(db: Db): Promise<Map<string, number>> {
  const { data } = await db.from('lead_blocklist').select('phone_key, created_at');
  return new Map((data ?? []).map((r) => [r.phone_key as string, Date.parse(r.created_at as string)]));
}

interface LeadRow {
  id: string;
  phone: string | null;
  created_at: string;
  conversation_id: string;
  meta_lead_id: string | null;
  form_answers: Record<string, string> | null;
  source: Record<string, unknown> | null;
}

async function readLeads(db: Db): Promise<LeadRow[]> {
  const rows: LeadRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('leads')
      .select('id, phone, created_at, conversation_id, meta_lead_id, form_answers, source')
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as LeadRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/**
 * Lê os formulários da Meta na Zernio e põe no pipeline quem ainda não está lá:
 *  - se a pessoa já tem conversa no CRM, só liga o Lead ID e copia as respostas;
 *  - se não tem, cria um card "só formulário" em Novo lead (sem conversa, nada é enviado).
 * Quando ela escrever, a sincronização das conversas encaixa o card na conversa.
 */
export async function importFormLeads(
  db: Db,
  opts: { accountId: string; stageId: string; now: Date },
): Promise<FormImportResult> {
  const { data: claimed } = await db.rpc('form_import_claim', { p_min_seconds: MIN_GAP_SECONDS });
  if (claimed !== true) return { created: 0, linked: 0, skipped: 'recent' };

  const forms = (await readForms(opts.now)).map(readFormLead).filter((f) => f !== null);
  if (forms.length === 0) return { created: 0, linked: 0 };

  const leads = await readLeads(db);
  const existing: ExistingLead[] = leads.map((l) => ({
    id: l.id,
    phone: l.phone,
    created_at: l.created_at,
    conversation_id: l.conversation_id,
    meta_lead_id: l.meta_lead_id,
    has_answers: !!l.form_answers && Object.keys(l.form_answers).length > 0,
  }));
  const sourceOf = new Map(leads.map((l) => [l.id, l.source ?? {}]));

  const { data: settings } = await db.from('meta_settings').select('import_form_ids').eq('id', true).maybeSingle();
  const allowed = (settings?.import_form_ids as string[] | null | undefined) ?? null;
  const blocked = await readBlocklist(db);
  const plan = planFormImport(forms, existing, allowed, blocked);

  let linked = 0;
  await inChunks(plan.link, CONCURRENCY, async (a) => {
    const patch: Record<string, unknown> = {
      meta_lead_id: a.metaLeadId,
      meta_lead_created_at: a.metaLeadCreatedAt,
      source: { ...sourceOf.get(a.leadId), ...a.source },
    };
    if (a.answers) patch.form_answers = a.answers;
    const { error } = await db.from('leads').update(patch).eq('id', a.leadId).is('meta_lead_id', null);
    if (!error) linked++;
  });

  let created = 0;
  await inChunks(plan.create, CONCURRENCY, async (card) => {
    const { error } = await db.from('leads').upsert(
      {
        account_id: opts.accountId,
        conversation_id: card.conversation_id,
        platform: 'whatsapp',
        name: card.name,
        phone: card.phone,
        username: card.phone,
        stage_id: opts.stageId,
        source: card.source,
        form_answers: card.form_answers,
        meta_lead_id: card.meta_lead_id,
        meta_lead_created_at: card.created_at,
        created_at: card.created_at,
        stage_changed_at: card.created_at,
      },
      { onConflict: 'account_id,conversation_id', ignoreDuplicates: true },
    );
    if (!error) created++;
  });

  return { created, linked };
}

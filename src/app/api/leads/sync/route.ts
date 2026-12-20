import { parseLeadForm } from '@/lib/lead-form';
import { computeMessageStats, type Direction } from '@/lib/message-stats';
import { fetchMessageAccounts, readSettings } from '@/lib/server/settings';
import { hasApiKey, missingKeyResponse, passthrough, zernioFetch } from '@/lib/server/zernio';
import { createClient } from '@/lib/supabase/server';
import type { Conversation, Message } from '@/lib/types';

const MAX_PAGES = 5;
const MAX_FORM_FETCHES = 25;
const CONCURRENCY = 5;
/** Leads whose messages are read per sync, so the first runs fill in the history gradually. */
const MAX_STATS_PER_SYNC = 30;
const MESSAGES_PAGE = 100;
/** Meta's own service chat, not a customer. */
const SYSTEM_PARTICIPANTS = new Set(['WhatsApp Business']);

interface ConversationsPage {
  data?: Conversation[];
  pagination?: { hasMore?: boolean; nextCursor?: string | null };
}

async function inChunks<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

async function findFormAnswers(conv: Conversation) {
  const fromLast = parseLeadForm(conv.lastMessage);
  if (fromLast) return fromLast;
  const params = new URLSearchParams({ accountId: conv.accountId, sortOrder: 'asc', limit: '30' });
  try {
    const res = await zernioFetch(
      `/v1/inbox/conversations/${encodeURIComponent(conv.id)}/messages?${params}`,
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { messages?: Message[] };
    for (const m of body.messages ?? []) {
      if (m.direction !== 'incoming') continue;
      const parsed = parseLeadForm(m.message);
      if (parsed) return parsed;
    }
  } catch {
    // Best effort: the lead is still created, answers can be read in the chat.
  }
  return null;
}


async function readMessageStats(accountId: string, conversationId: string) {
  const base = `/v1/inbox/conversations/${encodeURIComponent(conversationId)}/messages`;
  const params = new URLSearchParams({ accountId, sortOrder: 'asc', limit: String(MESSAGES_PAGE) });
  const res = await zernioFetch(`${base}?${params}`);
  if (!res.ok) return null;
  const messages = ((await res.json()) as { messages?: Message[] }).messages ?? [];
  let last: Direction | undefined;
  if (messages.length >= MESSAGES_PAGE) {
    const latest = new URLSearchParams({ accountId, sortOrder: 'desc', limit: '1' });
    const r2 = await zernioFetch(`${base}?${latest}`);
    if (r2.ok) last = ((await r2.json()) as { messages?: Message[] }).messages?.[0]?.direction;
  }
  return computeMessageStats(messages, last);
}

function sourceOf(conv: Conversation) {
  const ad = conv.adAttribution;
  const meta = conv.metadata ?? {};
  const source = {
    campaignName: ad?.campaignName,
    adSetName: ad?.adSetName,
    adName: ad?.name,
    adId: ad?.adId ?? (typeof meta.ctwa_source_id === 'string' ? meta.ctwa_source_id : undefined),
    sourceUrl: typeof meta.ctwa_source_url === 'string' ? meta.ctwa_source_url : undefined,
  };
  return Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined));
}

/** Pulls WhatsApp conversations from Zernio and keeps one lead per conversation. */
export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const supabase = await createClient();

  const accountsResult = await fetchMessageAccounts();
  if (accountsResult instanceof Response) return accountsResult;
  const { selectedAccountIds } = readSettings({
    accounts: accountsResult.accounts,
    cookieHeader: req.headers.get('cookie'),
  });
  const selected = new Set(selectedAccountIds);

  const conversations: Conversation[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ platform: 'whatsapp', limit: '100' });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`/v1/inbox/conversations?${params}`);
    if (!res.ok) return passthrough(res);
    const body = (await res.json()) as ConversationsPage;
    conversations.push(...(body.data ?? []));
    cursor = body.pagination?.nextCursor ?? null;
    if (!body.pagination?.hasMore || !cursor) break;
  }

  const customers = conversations.filter(
    (c) =>
      selected.has(c.accountId) &&
      c.status !== 'archived' &&
      !SYSTEM_PARTICIPANTS.has(c.participantName ?? ''),
  );

  const { data: stage, error: stageError } = await supabase
    .from('pipeline_stages')
    .select('id')
    .eq('slug', 'novo-lead')
    .single();
  if (stageError || !stage) {
    return Response.json(
      { error: 'Etapa "Novo lead" não encontrada no banco.', code: 'missing_stage' },
      { status: 500 },
    );
  }

  const existing = new Map<
    string,
    { id: string; last_message_at: string | null; picture_url: string | null }
  >();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('leads')
      .select('id, account_id, conversation_id, last_message_at, picture_url')
      .range(from, from + 999);
    if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });
    for (const row of data ?? []) {
      existing.set(`${row.account_id}:${row.conversation_id}`, row);
    }
    if (!data || data.length < 1000) break;
  }

  const fresh = customers.filter((c) => !existing.has(`${c.accountId}:${c.id}`));
  const rows: Record<string, unknown>[] = [];
  let formFetches = 0;
  await inChunks(fresh, CONCURRENCY, async (conv) => {
    const answers =
      parseLeadForm(conv.lastMessage) ??
      (formFetches++ < MAX_FORM_FETCHES ? await findFormAnswers(conv) : null);
    rows.push({
      account_id: conv.accountId,
      conversation_id: conv.id,
      platform: 'whatsapp',
      name: conv.participantName ?? null,
      phone: conv.participantUsername ?? null,
      username: conv.participantUsername ?? null,
      stage_id: stage.id,
      source: sourceOf(conv),
      form_answers: answers ?? {},
      last_message: conv.lastMessage?.slice(0, 500) ?? null,
      last_message_at: conv.updatedTime,
      picture_url: conv.participantPicture ?? null,
    });
  });

  if (rows.length > 0) {
    const { error } = await supabase
      .from('leads')
      .upsert(rows, { onConflict: 'account_id,conversation_id', ignoreDuplicates: true });
    if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });
  }

  const changed = customers.filter((c) => {
    const row = existing.get(`${c.accountId}:${c.id}`);
    if (!row) return false;
    const photoChanged = !!c.participantPicture && c.participantPicture !== row.picture_url;
    return (
      photoChanged ||
      new Date(row.last_message_at ?? 0).getTime() !== new Date(c.updatedTime).getTime()
    );
  });
  await inChunks(changed, 10, async (conv) => {
    const row = existing.get(`${conv.accountId}:${conv.id}`)!;
    await supabase
      .from('leads')
      .update({
        last_message: conv.lastMessage?.slice(0, 500) ?? null,
        last_message_at: conv.updatedTime,
        name: conv.participantName ?? null,
        ...(conv.participantPicture ? { picture_url: conv.participantPicture } : {}),
      })
      .eq('id', row.id);
  });

  // Read messages for new or changed leads (response time, engagement, who spoke last).
  const stale: { id: string; account_id: string; conversation_id: string; last_message_at: string | null; messages_synced_at: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await supabase
      .from('leads')
      .select('id, account_id, conversation_id, last_message_at, messages_synced_at')
      .range(from, from + 999);
    for (const row of data ?? []) {
      const synced = row.messages_synced_at ? new Date(row.messages_synced_at).getTime() : 0;
      const last = row.last_message_at ? new Date(row.last_message_at).getTime() : 0;
      if (!synced || synced < last) stale.push(row);
    }
    if (!data || data.length < 1000) break;
  }
  stale.sort((a, b) => Number(!!a.messages_synced_at) - Number(!!b.messages_synced_at));
  let measured = 0;
  await inChunks(stale.slice(0, MAX_STATS_PER_SYNC), CONCURRENCY, async (row) => {
    try {
      const stats = await readMessageStats(row.account_id, row.conversation_id);
      if (!stats) return;
      const { error } = await supabase
        .from('leads')
        .update({ ...stats, messages_synced_at: new Date().toISOString() })
        .eq('id', row.id);
      if (!error) measured++;
    } catch {
      // Best effort: tried again on the next sync.
    }
  });

  return Response.json({
    created: rows.length,
    updated: changed.length,
    total: customers.length,
    measured,
    pending: Math.max(0, stale.length - measured),
  });
}

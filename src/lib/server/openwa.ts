import { after } from 'next/server';
import type { Conversation, Message } from '@/lib/types';

/**
 * Canal WhatsApp "Business" (não oficial, QR code): um gateway OpenWA próprio, fora da Zernio.
 * Quantas instâncias quiser — cada uma vira uma conta própria no CRM. Sem as env vars do
 * servidor, esse canal simplesmente não aparece em lugar nenhum.
 */
const BASE = (process.env.OPENWA_BASE_URL || '').replace(/\/$/, '');
const API_KEY = process.env.OPENWA_API_KEY || '';

const ACCOUNT_PREFIX = 'openwa:';

export const ZERNIO_WHATSAPP_LABEL = 'WhatsApp oficial';

export function openwaConfigured(): boolean {
  return Boolean(BASE && API_KEY);
}

/** Id de conta do CRM para uma instância (session_id do OpenWA). */
export function openwaAccountId(sessionId: string): string {
  return `${ACCOUNT_PREFIX}${sessionId}`;
}

/** O session_id do OpenWA, se este accountId for desse canal. */
export function openwaSessionIdOf(accountId: string): string | null {
  return accountId.startsWith(ACCOUNT_PREFIX) ? accountId.slice(ACCOUNT_PREFIX.length) : null;
}

function openwaFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('X-API-Key', API_KEY);
  return fetch(`${BASE}${path}`, { ...init, headers, cache: 'no-store' });
}

/** Never expose the key or URL credentials/query parameters to the browser. */
export function openwaConnectionInfo() {
  let origin: string | null = null;
  try { origin = new URL(BASE).origin; } catch { /* unconfigured or invalid */ }
  return { configured: openwaConfigured(), origin, hasKey: Boolean(API_KEY) };
}

export async function openwaTestConnection(): Promise<boolean> {
  if (!openwaConfigured()) return false;
  try {
    const res = await openwaFetch('/api/sessions', { signal: AbortSignal.timeout(8000), redirect: 'error' });
    // A successful gateway response must actually be JSON, not an HTML login page.
    if (!res.ok) return false;
    const data = await res.json();
    return Array.isArray(data) || (Boolean(data) && typeof data === 'object' && Array.isArray(data.sessions));
  } catch { return false; }
}

function sessionFetch(sessionId: string, path: string, init?: RequestInit): Promise<Response> {
  return openwaFetch(`/api/sessions/${sessionId}${path}`, init);
}

/** Chamada a uma rota da sessão, para os outros módulos do servidor (a chave não sai daqui). */
export const openwaSessionFetch = sessionFetch;

// The OpenWA batch endpoint accepts at most 50 ids and can return partial results.
// Keep photos per session (the same chat can have different visibility in another session).
// This bounded cache is local to the server process; a cold start simply fetches photos again.
const PICTURE_BATCH_SIZE = 50;
const PICTURE_TTL_MS = 15 * 60_000;
const NO_PICTURE_TTL_MS = 60_000;
const PICTURE_FETCH_BUDGET_MS = 10_000;
const MAX_CACHED_PICTURES = 5_000;

const pictureCache = new Map<string, { url: string | null; expiresAt: number }>();
const pictureRequests = new Map<string, Promise<void>>();

function pictureKey(sessionId: string, chatId: string): string {
  return JSON.stringify([sessionId, chatId]);
}

function cachedPicture(sessionId: string, chatId: string): string | null | undefined {
  const entry = pictureCache.get(pictureKey(sessionId, chatId));
  return entry && entry.expiresAt > Date.now() ? entry.url : undefined;
}

function rememberPicture(sessionId: string, chatId: string, url: string | null): void {
  const key = pictureKey(sessionId, chatId);
  pictureCache.delete(key);
  pictureCache.set(key, {
    url,
    expiresAt: Date.now() + (url === null ? NO_PICTURE_TTL_MS : PICTURE_TTL_MS),
  });
  if (pictureCache.size > MAX_CACHED_PICTURES) {
    const oldest = pictureCache.keys().next().value;
    if (oldest !== undefined) pictureCache.delete(oldest);
  }
}

async function refreshPictures(sessionId: string, chatIds: string[]): Promise<void> {
  const missing = [...new Set(chatIds)].filter((id) => id && cachedPicture(sessionId, id) === undefined);
  if (!missing.length) return;

  // Share one time budget across batches so avatar enrichment cannot stall the inbox indefinitely.
  // Fetch sequentially: OpenWA already runs multiple engine lookups in each batch.
  const signal = AbortSignal.timeout(PICTURE_FETCH_BUDGET_MS);
  try {
    for (let i = 0; i < missing.length && !signal.aborted; i += PICTURE_BATCH_SIZE) {
      const batch = missing.slice(i, i + PICTURE_BATCH_SIZE);
      const params = new URLSearchParams({ ids: batch.join(',') });
      const res = await sessionFetch(sessionId, `/contacts/profile-pictures?${params}`, { signal });
      if (!res.ok) return;
      const body = (await res.json()) as { pictures?: Record<string, unknown> } | null;
      const pictures = body?.pictures;
      if (!pictures || typeof pictures !== 'object' || Array.isArray(pictures)) return;

      let partial = false;
      for (const id of batch) {
        // Missing keys mean a lookup was skipped, not that the contact has no picture.
        if (!Object.hasOwn(pictures, id)) {
          partial = true;
          continue;
        }
        const url = pictures[id];
        if (url === null) {
          // The API also returns null on a failed individual lookup. Retry it sooner.
          rememberPicture(sessionId, id, null);
        } else if (typeof url === 'string' && url.startsWith('https://')) {
          rememberPicture(sessionId, id, url);
        }
      }
      // OpenWA stops a partial batch after an engine timeout. Resume on the next poll.
      if (partial) return;
    }
  } catch {
    // An unavailable/slow avatar endpoint must not prevent listing conversations.
  }
}

async function enrichPictures(sessionId: string, chatIds: string[]): Promise<void> {
  const pending = pictureRequests.get(sessionId);
  if (pending) return pending;
  const request = refreshPictures(sessionId, chatIds);
  pictureRequests.set(sessionId, request);
  try {
    await request;
  } finally {
    if (pictureRequests.get(sessionId) === request) pictureRequests.delete(sessionId);
  }
}

// Resolve o telefone por trás de um @lid (privacy id) de autor de mensagem de grupo.
// Sem endpoint em lote (ao contrário das fotos): um GET por id, sequencial, com orçamento de tempo.
const PHONE_TTL_MS = 60 * 60_000;
const NO_PHONE_TTL_MS = 5 * 60_000;
const PHONE_FETCH_BUDGET_MS = 6_000;
const MAX_CACHED_PHONES = 5_000;

const phoneCache = new Map<string, { phone: string | null; expiresAt: number }>();
const phoneRequests = new Map<string, Promise<void>>();

function phoneKey(sessionId: string, authorId: string): string {
  return JSON.stringify([sessionId, authorId]);
}

function cachedPhoneFor(sessionId: string, authorId: string): string | null | undefined {
  const entry = phoneCache.get(phoneKey(sessionId, authorId));
  return entry && entry.expiresAt > Date.now() ? entry.phone : undefined;
}

function rememberPhone(sessionId: string, authorId: string, phone: string | null): void {
  const key = phoneKey(sessionId, authorId);
  phoneCache.delete(key);
  phoneCache.set(key, { phone, expiresAt: Date.now() + (phone === null ? NO_PHONE_TTL_MS : PHONE_TTL_MS) });
  if (phoneCache.size > MAX_CACHED_PHONES) {
    const oldest = phoneCache.keys().next().value;
    if (oldest !== undefined) phoneCache.delete(oldest);
  }
}

async function refreshAuthorPhones(sessionId: string, authorIds: string[]): Promise<void> {
  const missing = [...new Set(authorIds)].filter((id) => cachedPhoneFor(sessionId, id) === undefined);
  if (!missing.length) return;
  const signal = AbortSignal.timeout(PHONE_FETCH_BUDGET_MS);
  try {
    for (const id of missing) {
      if (signal.aborted) break;
      try {
        const res = await sessionFetch(sessionId, `/contacts/${encodeURIComponent(id)}/phone`, { signal });
        if (!res.ok) {
          rememberPhone(sessionId, id, null);
          continue;
        }
        const data = (await res.json()) as { phone?: string | null };
        rememberPhone(sessionId, id, typeof data.phone === 'string' ? data.phone : null);
      } catch {
        // Uma falha pontual não deve travar as demais; tenta de novo no próximo poll.
      }
    }
  } catch {
    // Orçamento de tempo estourado: o resto fica sem telefone até o próximo poll.
  }
}

async function enrichAuthorPhones(sessionId: string, authorIds: string[]): Promise<void> {
  const pending = phoneRequests.get(sessionId);
  if (pending) return pending;
  const request = refreshAuthorPhones(sessionId, authorIds);
  phoneRequests.set(sessionId, request);
  try {
    await request;
  } finally {
    if (phoneRequests.get(sessionId) === request) phoneRequests.delete(sessionId);
  }
}

/** Telefone do autor de uma mensagem de grupo, só quando dá pra resolver sem mostrar o id cru. */
function authorPhoneFallback(sessionId: string, author: string | null | undefined): string | null {
  if (!author) return null;
  if (author.endsWith('@c.us') || author.endsWith('@s.whatsapp.net')) return author.split('@')[0];
  if (author.endsWith('@lid')) return cachedPhoneFor(sessionId, author) ?? null;
  return null;
}

// Nome/telefone de quem mandou a última mensagem de um grupo, pra prévia "Nome: mensagem" na
// lista de conversas. A API de chats não devolve isso, então olhamos a última mensagem guardada;
// a chave inclui o timestamp, então um grupo sem mensagem nova nunca é buscado de novo.
const LAST_SENDER_TTL_MS = 60 * 60_000;
const MAX_CACHED_LAST_SENDERS = 2_000;
const lastSenderCache = new Map<string, { name: string | null; expiresAt: number }>();

function lastSenderKey(sessionId: string, chatId: string, timestamp: number): string {
  return JSON.stringify([sessionId, chatId, timestamp]);
}

function rememberLastSender(key: string, name: string | null): void {
  lastSenderCache.delete(key);
  lastSenderCache.set(key, { name, expiresAt: Date.now() + LAST_SENDER_TTL_MS });
  if (lastSenderCache.size > MAX_CACHED_LAST_SENDERS) {
    const oldest = lastSenderCache.keys().next().value;
    if (oldest !== undefined) lastSenderCache.delete(oldest);
  }
}

async function enrichLastGroupSenders(sessionId: string, groups: OpenwaChat[]): Promise<void> {
  const pending = groups.filter((c) => !lastSenderCache.has(lastSenderKey(sessionId, c.id, c.timestamp ?? 0)));
  if (!pending.length) return;
  const signal = AbortSignal.timeout(PICTURE_FETCH_BUDGET_MS);
  for (const chat of pending) {
    if (signal.aborted) break;
    const key = lastSenderKey(sessionId, chat.id, chat.timestamp ?? 0);
    try {
      const last = (await openwaListMessages(sessionId, chat.id, { limit: 1, sortOrder: 'desc' }))[0];
      rememberLastSender(key, last ? (last.senderName ?? null) : null);
    } catch {
      // Sem a última mensagem, a prévia só fica sem o nome do remetente — nada quebra.
    }
  }
}

interface OpenwaChat {
  id: string;
  name?: string;
  phone?: string;
  isGroup?: boolean;
  kind?: string;
  unreadCount?: number;
  timestamp?: number;
  lastMessage?: string;
  lastMessageType?: string;
  archived?: boolean;
}

interface OpenwaStoredMessage {
  id: string;
  chatId: string;
  from?: string | null;
  to?: string | null;
  /** JID de quem mandou, em grupo (o `from` é o jid do grupo, não de quem escreveu). */
  author?: string | null;
  /** Nome de quem mandou, em grupo; a API não chama isso de "senderName". */
  chatName?: string | null;
  body?: string | null;
  type?: string;
  /** Id da mensagem no WhatsApp: é por ele que o arquivo é baixado. */
  waMessageId?: string | null;
  metadata?: { media?: { mimetype?: string; filename?: string | null; omitted?: boolean; sizeBytes?: number } } | null;
  direction: 'incoming' | 'outgoing';
  timestamp?: number | null;
  status?: string;
  createdAt: string;
}

const CHAT_LIMIT = 200;

function isGroupChat(c: OpenwaChat): boolean {
  return Boolean(c.isGroup) || c.kind === 'group' || c.id.endsWith('@g.us');
}

/** Status (stories), listas de transmissão e canais do WhatsApp: não são conversa com ninguém. */
function isBroadcastChat(c: OpenwaChat): boolean {
  return c.id.endsWith('@broadcast') || c.id.endsWith('@newsletter');
}

function chatToConversation(sessionId: string, c: OpenwaChat): Conversation {
  const isGroup = isGroupChat(c);
  const lastSender = isGroup ? lastSenderCache.get(lastSenderKey(sessionId, c.id, c.timestamp ?? 0)) : undefined;
  return {
    id: c.id,
    accountId: openwaAccountId(sessionId),
    platform: 'whatsapp',
    participantId: c.id,
    participantName: c.name || c.phone || c.id.split('@')[0],
    participantUsername: isGroup ? null : (c.phone ?? c.id.split('@')[0] ?? null),
    participantPicture: cachedPicture(sessionId, c.id) ?? null,
    lastMessage: c.lastMessage ?? '',
    lastMessageSenderName: lastSender?.name ?? null,
    updatedTime: new Date((c.timestamp ?? 0) * 1000).toISOString(),
    status: c.archived ? 'archived' : 'active',
    unreadCount: c.unreadCount,
    isGroup,
  };
}

/** Tipo de arquivo do gateway → tipo de anexo que a conversa sabe desenhar. */
const ATTACHMENT_TYPE: Record<string, string> = {
  image: 'image',
  video: 'video',
  audio: 'audio',
  voice: 'audio',
  ptt: 'audio',
  sticker: 'sticker',
  document: 'file',
};

/** Sem arquivo e sem texto, ao menos dizer o que era. */
const EMPTY_LABEL: Record<string, string> = {
  location: '📍 Localização',
  contact: '👤 Contato',
  poll: '📊 Enquete',
  call: '📞 Ligação',
};

/** O gateway nunca recebeu o arquivo (comum em mensagens antigas do histórico). */
function neverStored(m: OpenwaStoredMessage): boolean {
  const media = m.metadata?.media;
  return !!media?.omitted && !media.sizeBytes && !media.mimetype;
}

function attachmentsOf(sessionId: string, m: OpenwaStoredMessage): Message['attachments'] {
  const type = ATTACHMENT_TYPE[m.type ?? ''];
  if (!type || !m.waMessageId || neverStored(m)) return undefined;
  const name = m.metadata?.media?.filename || undefined;
  const params = new URLSearchParams({ accountId: openwaAccountId(sessionId), ...(name ? { name } : {}) });
  const path = `/api/conversations/${encodeURIComponent(m.chatId)}/messages/${encodeURIComponent(m.waMessageId)}/media`;
  return [{ type, url: `${path}?${params}`, name, mimeType: m.metadata?.media?.mimetype || undefined }];
}

/** Arquivo de uma mensagem, direto do gateway. */
export function openwaFetchMedia(sessionId: string, chatId: string, messageId: string): Promise<Response> {
  return sessionFetch(sessionId, `/messages/${encodeURIComponent(chatId)}/${encodeURIComponent(messageId)}/media`);
}

function storedToMessage(sessionId: string, m: OpenwaStoredMessage): Message {
  return {
    id: m.id,
    conversationId: m.chatId,
    accountId: openwaAccountId(sessionId),
    platform: 'whatsapp',
    message: m.body || (neverStored(m) ? '📎 Arquivo não disponível' : EMPTY_LABEL[m.type ?? '']) || '',
    attachments: attachmentsOf(sessionId, m),
    direction: m.direction,
    createdAt: m.timestamp ? new Date(m.timestamp * 1000).toISOString() : m.createdAt,
    senderId: m.author ?? m.from ?? undefined,
    senderName: m.chatName ?? undefined,
    senderPhone: authorPhoneFallback(sessionId, m.author),
    deliveryStatus:
      m.type === 'revoked' ? 'deleted' : m.status === 'pending' ? undefined : (m.status as Message['deliveryStatus']),
  };
}

/** Quanto a lista espera por fotos e nomes antes de responder sem eles. */
const ENRICH_GRACE_MS = 800;

/** Espera só um pouco; o que faltar termina depois da resposta e aparece na próxima atualização. */
async function finishInBackground(work: Promise<unknown>): Promise<void> {
  const safe = work.catch(() => {});
  try {
    after(() => safe);
  } catch {
    // Fora de uma requisição (testes): a promessa segue sozinha.
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([safe, new Promise((resolve) => (timer = setTimeout(resolve, ENRICH_GRACE_MS)))]);
  clearTimeout(timer);
}

/**
 * Lista de chats (conversas) de uma instância, já no formato que o resto do CRM espera.
 * Com `background`, não segura a resposta esperando fotos e remetentes.
 * Com `hideGroups`, pede mais chats ao servidor para os grupos não ocuparem o lugar das conversas.
 */
export async function openwaListConversations(
  sessionId: string,
  opts?: { background?: boolean; hideGroups?: boolean },
): Promise<Conversation[]> {
  if (!openwaConfigured()) return [];
  const startedAt = Date.now();
  const res = await sessionFetch(sessionId, `/chats?limit=${opts?.hideGroups ? 1000 : CHAT_LIMIT}`);
  if (!res.ok) return [];
  const received = (await res.json()) as OpenwaChat[];
  // Só tempo e quantidade: nada das conversas vai para o log.
  console.info(`tempo openwa/chats ${Date.now() - startedAt}ms (${received.length})`);
  const all = received.filter((c) => !isBroadcastChat(c));
  const chats = opts?.hideGroups ? all.filter((c) => !isGroupChat(c)).slice(0, CHAT_LIMIT) : all;
  const groups = chats.filter(isGroupChat);
  const enrich = Promise.all([
    enrichPictures(sessionId, chats.map((c) => c.id)),
    enrichLastGroupSenders(sessionId, groups),
  ]);
  if (opts?.background) await finishInBackground(enrich);
  else await enrich;
  return chats.map((c) => chatToConversation(sessionId, c));
}

/** Histórico guardado (banco do próprio OpenWA) de uma conversa. */
export async function openwaListMessages(
  sessionId: string,
  chatId: string,
  opts?: { limit?: number; sortOrder?: 'asc' | 'desc' },
): Promise<Message[]> {
  if (!openwaConfigured()) return [];
  const params = new URLSearchParams({
    chatId,
    limit: String(opts?.limit ?? 100),
    orderBy: 'timestamp',
    // Os arquivos vêm sob demanda, um a um: embutidos, a lista passaria de vários megas.
    inlineMedia: 'false',
  });
  const res = await sessionFetch(sessionId, `/messages?${params}`);
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: OpenwaStoredMessage[] };
  const lidAuthors = (body.messages ?? [])
    .map((m) => m.author)
    .filter((id): id is string => !!id && id.endsWith('@lid'));
  if (lidAuthors.length) await enrichAuthorPhones(sessionId, lidAuthors);
  const rows = (body.messages ?? []).map((m) => storedToMessage(sessionId, m));
  // A API devolve mais recente primeiro; o CRM, por padrão, quer do mais antigo pro mais novo.
  if (opts?.sortOrder !== 'desc') rows.reverse();
  return rows;
}

export interface OpenwaSessionInfo {
  status:
    | 'created'
    | 'initializing'
    | 'qr_ready'
    | 'authenticating'
    | 'ready'
    | 'disconnected'
    | 'action_required'
    | 'failed'
    | 'not_found';
  phone: string | null;
  pushName: string | null;
  lastError: string | null;
}

/** Estado atual de uma instância (conectada, aguardando QR, etc.). */
export async function openwaSessionStatus(sessionId: string): Promise<OpenwaSessionInfo | null> {
  if (!openwaConfigured()) return null;
  const res = await sessionFetch(sessionId, '');
  if (res.status === 404) return { status: 'not_found', phone: null, pushName: null, lastError: null };
  if (!res.ok) return null;
  const data = (await res.json()) as {
    status: OpenwaSessionInfo['status'];
    phone: string | null;
    pushName: string | null;
    lastError: string | null;
  };
  return { status: data.status, phone: data.phone, pushName: data.pushName, lastError: data.lastError };
}

/** QR code (PNG data URL) atual de uma instância, só quando ela está pedindo para escanear. */
export async function openwaQrCode(sessionId: string): Promise<string | null> {
  if (!openwaConfigured()) return null;
  const res = await sessionFetch(sessionId, '/qr');
  if (!res.ok) return null;
  const data = (await res.json()) as { qrCode?: string };
  return data.qrCode ?? null;
}

/** Cria uma instância nova no OpenWA e já a inicia (pedindo o primeiro QR). */
export async function openwaCreateSession(
  name: string,
): Promise<{ ok: true; sessionId: string } | { ok: false; error: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal WhatsApp Business não configurado.' };
  const safeName = name.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 50) || 'instancia';
  const res = await openwaFetch('/api/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: `${safeName}-${Date.now().toString(36)}` }),
  });
  if (!res.ok) return { ok: false, error: await res.text() };
  const data = (await res.json()) as { id: string };
  await sessionFetch(data.id, '/start', { method: 'POST' });
  return { ok: true, sessionId: data.id };
}

/** (Re)inicia a instância — gera um QR novo quando ela não está conectada. */
export async function openwaStart(sessionId: string): Promise<{ ok: boolean; error?: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal não configurado.' };
  const res = await sessionFetch(sessionId, '/start', { method: 'POST' });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

/** Desconecta sem apagar a instância (dá para reconectar com um QR novo depois). */
export async function openwaLogout(sessionId: string): Promise<{ ok: boolean; error?: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal não configurado.' };
  const res = await sessionFetch(sessionId, '/logout', { method: 'POST' });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

/** Apaga a instância por completo no OpenWA. */
export async function openwaDeleteSession(sessionId: string): Promise<{ ok: boolean; error?: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal não configurado.' };
  const res = await sessionFetch(sessionId, '', { method: 'DELETE' });
  if (!res.ok && res.status !== 404) return { ok: false, error: await res.text() };
  return { ok: true };
}

function formatReleaseTime(retryAfterSeconds: number): string {
  const at = new Date(Date.now() + retryAfterSeconds * 1000);
  return at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
}

/** Erro cru do OpenWA (`{ code, message, retryAfterSeconds }`) traduzido pra algo que dá pra mostrar na tela. */
function friendlyOpenwaError(rawBody: string): { error: string; code?: string; retryAfterSeconds?: number } {
  let parsed: { code?: string; message?: string; retryAfterSeconds?: number } | null = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    // Corpo não é JSON (texto cru, página de erro...): segue sem detalhe extra.
  }
  if (parsed?.code === 'SEND_PACING_LIMITED' && typeof parsed.retryAfterSeconds === 'number') {
    return {
      error: `Limite diário de envio deste número atingido. Libera às ${formatReleaseTime(parsed.retryAfterSeconds)}.`,
      code: parsed.code,
      retryAfterSeconds: parsed.retryAfterSeconds,
    };
  }
  return { error: parsed?.message || rawBody || 'Falha ao enviar pelo WhatsApp Business.', code: parsed?.code };
}

export type OpenwaMediaKind = 'image' | 'video' | 'audio' | 'document';

const MEDIA_ENDPOINT: Record<OpenwaMediaKind, string> = {
  image: 'send-image',
  video: 'send-video',
  audio: 'send-audio',
  document: 'send-document',
};

/** Arquivo (imagem, vídeo, áudio ou documento) de uma instância. Devolve o id da mensagem. */
export async function openwaSendMedia(
  sessionId: string,
  chatId: string,
  kind: OpenwaMediaKind,
  file: File,
  opts?: { caption?: string; ptt?: boolean },
): Promise<
  | { ok: true; messageId: string }
  | { ok: false; status: number; error: string; code?: string; retryAfterSeconds?: number }
> {
  if (!openwaConfigured()) return { ok: false, status: 503, error: 'Canal WhatsApp Business não configurado.' };
  let base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
  let mimetype = file.type || undefined;
  let filename = file.name || undefined;
  // Mensagem de voz só toca no WhatsApp em Ogg/Opus. O Chrome grava MP4 (ou WebM) e o envio do
  // gateway não converte nada sozinho, então a conversão é pedida antes.
  if (kind === 'audio' && opts?.ptt && !mimetype?.startsWith('audio/ogg')) {
    const converted = await sessionFetch(sessionId, '/media/convert/voice', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ base64 }),
    });
    if (!converted.ok) {
      console.error('Conversão da mensagem de voz falhou:', converted.status, await converted.text());
      return {
        ok: false,
        status: converted.status,
        error: 'Não foi possível converter o áudio para o WhatsApp. A mensagem não foi enviada.',
      };
    }
    ({ base64, mimetype } = (await converted.json()) as { base64: string; mimetype: string });
    filename = 'voz.ogg';
  }
  const res = await sessionFetch(sessionId, `/messages/${MEDIA_ENDPOINT[kind]}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chatId,
      base64,
      mimetype,
      filename,
      caption: opts?.caption || undefined,
      ...(kind === 'audio' && opts?.ptt ? { ptt: true } : {}),
    }),
  });
  if (!res.ok) {
    const rawBody = await res.text();
    return { ok: false, status: res.status, ...friendlyOpenwaError(rawBody) };
  }
  const data = (await res.json()) as { messageId: string };
  return { ok: true, messageId: data.messageId };
}

/** Link de chamada (áudio ou vídeo) do WhatsApp, pra mandar na conversa. */
export async function openwaCreateCallLink(
  sessionId: string,
  type: 'audio' | 'video',
): Promise<{ ok: true; link: string } | { ok: false; status: number; error: string }> {
  if (!openwaConfigured()) return { ok: false, status: 503, error: 'Canal WhatsApp Business não configurado.' };
  const res = await sessionFetch(sessionId, '/calls/link', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type, startTime: Date.now() }),
  });
  if (!res.ok) {
    const rawBody = await res.text();
    return { ok: false, status: res.status, error: friendlyOpenwaError(rawBody).error };
  }
  const data = (await res.json()) as { link: string };
  return { ok: true, link: data.link };
}

/** Envia um texto simples por uma instância. Devolve o id da mensagem (como a Zernio faz). */
export async function openwaSendText(
  sessionId: string,
  chatId: string,
  text: string,
): Promise<
  | { ok: true; messageId: string }
  | { ok: false; status: number; error: string; code?: string; retryAfterSeconds?: number }
> {
  if (!openwaConfigured()) return { ok: false, status: 503, error: 'Canal WhatsApp Business não configurado.' };
  const res = await sessionFetch(sessionId, '/messages/send-text', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chatId, text }),
  });
  if (!res.ok) {
    const rawBody = await res.text();
    return { ok: false, status: res.status, ...friendlyOpenwaError(rawBody) };
  }
  const data = (await res.json()) as { messageId: string };
  return { ok: true, messageId: data.messageId };
}

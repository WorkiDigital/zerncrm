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

function sessionFetch(sessionId: string, path: string, init?: RequestInit): Promise<Response> {
  return openwaFetch(`/api/sessions/${sessionId}${path}`, init);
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
  chatName?: string | null;
  body?: string | null;
  type?: string;
  direction: 'incoming' | 'outgoing';
  timestamp?: number | null;
  status?: string;
  createdAt: string;
}

function chatToConversation(sessionId: string, c: OpenwaChat): Conversation {
  return {
    id: c.id,
    accountId: openwaAccountId(sessionId),
    platform: 'whatsapp',
    participantId: c.id,
    participantName: c.name || c.phone || c.id.split('@')[0],
    participantUsername: c.phone ?? c.id.split('@')[0] ?? null,
    participantPicture: null,
    lastMessage: c.lastMessage ?? '',
    updatedTime: new Date((c.timestamp ?? 0) * 1000).toISOString(),
    status: c.archived ? 'archived' : 'active',
    unreadCount: c.unreadCount,
  };
}

function storedToMessage(sessionId: string, m: OpenwaStoredMessage): Message {
  return {
    id: m.id,
    conversationId: m.chatId,
    accountId: openwaAccountId(sessionId),
    platform: 'whatsapp',
    message: m.body ?? '',
    direction: m.direction,
    createdAt: m.timestamp ? new Date(m.timestamp * 1000).toISOString() : m.createdAt,
    senderId: m.from ?? undefined,
    senderName: m.chatName ?? undefined,
    deliveryStatus: m.status === 'pending' ? undefined : (m.status as Message['deliveryStatus']),
  };
}

/** Lista de chats (conversas) de uma instância, já no formato que o resto do CRM espera. */
export async function openwaListConversations(sessionId: string): Promise<Conversation[]> {
  if (!openwaConfigured()) return [];
  const res = await sessionFetch(sessionId, '/chats?limit=200');
  if (!res.ok) return [];
  const chats = (await res.json()) as OpenwaChat[];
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
  });
  const res = await sessionFetch(sessionId, `/messages?${params}`);
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: OpenwaStoredMessage[] };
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

/** Envia um texto simples por uma instância. Devolve o id da mensagem (como a Zernio faz). */
export async function openwaSendText(
  sessionId: string,
  chatId: string,
  text: string,
): Promise<{ ok: true; messageId: string } | { ok: false; status: number; error: string }> {
  if (!openwaConfigured()) return { ok: false, status: 503, error: 'Canal WhatsApp Business não configurado.' };
  const res = await sessionFetch(sessionId, '/messages/send-text', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chatId, text }),
  });
  if (!res.ok) {
    const body = await res.text();
    return { ok: false, status: res.status, error: body || 'Falha ao enviar pelo WhatsApp Business.' };
  }
  const data = (await res.json()) as { messageId: string };
  return { ok: true, messageId: data.messageId };
}

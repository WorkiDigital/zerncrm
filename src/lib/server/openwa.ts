import type { Conversation, Message } from '@/lib/types';

/**
 * Canal WhatsApp "Business" (não oficial, QR code): um gateway OpenWA próprio, fora da Zernio.
 * Tudo opcional — sem as env vars, esse canal simplesmente não aparece em lugar nenhum.
 */
const BASE = (process.env.OPENWA_BASE_URL || '').replace(/\/$/, '');
const SESSION_ID = process.env.OPENWA_SESSION_ID || '';
const API_KEY = process.env.OPENWA_API_KEY || '';

/** Identificador fixo desse canal dentro do CRM (platform=whatsapp, accountId=este valor). */
export const OPENWA_ACCOUNT_ID = 'openwa:whatsapp-business';
export const OPENWA_ACCOUNT_LABEL = 'WhatsApp Business';
export const ZERNIO_WHATSAPP_LABEL = 'WhatsApp oficial';

export function openwaConfigured(): boolean {
  return Boolean(BASE && SESSION_ID && API_KEY);
}

function openwaFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('X-API-Key', API_KEY);
  return fetch(`${BASE}/api/sessions/${SESSION_ID}${path}`, { ...init, headers, cache: 'no-store' });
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

function chatToConversation(c: OpenwaChat): Conversation {
  return {
    id: c.id,
    accountId: OPENWA_ACCOUNT_ID,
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

function storedToMessage(m: OpenwaStoredMessage): Message {
  return {
    id: m.id,
    conversationId: m.chatId,
    accountId: OPENWA_ACCOUNT_ID,
    platform: 'whatsapp',
    message: m.body ?? '',
    direction: m.direction,
    createdAt: m.timestamp ? new Date(m.timestamp * 1000).toISOString() : m.createdAt,
    senderId: m.from ?? undefined,
    senderName: m.chatName ?? undefined,
    deliveryStatus: m.status === 'pending' ? undefined : (m.status as Message['deliveryStatus']),
  };
}

/** Lista de chats (conversas) desse canal, já no formato que o resto do CRM espera. */
export async function openwaListConversations(): Promise<Conversation[]> {
  if (!openwaConfigured()) return [];
  const res = await openwaFetch('/chats?limit=200');
  if (!res.ok) return [];
  const chats = (await res.json()) as OpenwaChat[];
  return chats.map(chatToConversation);
}

/** Histórico guardado (banco do próprio OpenWA) de uma conversa. */
export async function openwaListMessages(
  chatId: string,
  opts?: { limit?: number; sortOrder?: 'asc' | 'desc' },
): Promise<Message[]> {
  if (!openwaConfigured()) return [];
  const params = new URLSearchParams({
    chatId,
    limit: String(opts?.limit ?? 100),
    orderBy: 'timestamp',
  });
  const res = await openwaFetch(`/messages?${params}`);
  if (!res.ok) return [];
  const body = (await res.json()) as { messages?: OpenwaStoredMessage[] };
  const rows = (body.messages ?? []).map(storedToMessage);
  // A API devolve mais recente primeiro; o CRM, por padrão, quer do mais antigo pro mais novo.
  if (opts?.sortOrder !== 'desc') rows.reverse();
  return rows;
}

export interface OpenwaSessionInfo {
  status: 'created' | 'initializing' | 'qr_ready' | 'authenticating' | 'ready' | 'disconnected' | 'action_required' | 'failed' | 'not_found';
  phone: string | null;
  pushName: string | null;
  lastError: string | null;
}

async function openwaSessionRaw(): Promise<Response> {
  return openwaFetch('');
}

/** Estado atual da sessão (conectado, aguardando QR, etc.). */
export async function openwaSessionStatus(): Promise<OpenwaSessionInfo | null> {
  if (!openwaConfigured()) return null;
  const res = await openwaSessionRaw();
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

/** QR code (PNG data URL) atual, só quando a sessão está pedindo para escanear. */
export async function openwaQrCode(): Promise<string | null> {
  if (!openwaConfigured()) return null;
  const res = await openwaFetch('/qr');
  if (!res.ok) return null;
  const data = (await res.json()) as { qrCode?: string };
  return data.qrCode ?? null;
}

/** (Re)inicia a sessão — gera um QR novo quando ela não está conectada. */
export async function openwaStart(): Promise<{ ok: boolean; error?: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal não configurado.' };
  const res = await openwaFetch('/start', { method: 'POST' });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

/** Desconecta sem apagar a sessão (dá para reconectar com um QR novo depois). */
export async function openwaLogout(): Promise<{ ok: boolean; error?: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal não configurado.' };
  const res = await openwaFetch('/logout', { method: 'POST' });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

/** Apaga a sessão por completo no OpenWA. Depois disso o canal fica inoperante até configurar outra. */
export async function openwaDeleteSession(): Promise<{ ok: boolean; error?: string }> {
  if (!openwaConfigured()) return { ok: false, error: 'Canal não configurado.' };
  const res = await openwaFetch('', { method: 'DELETE' });
  if (!res.ok && res.status !== 404) return { ok: false, error: await res.text() };
  return { ok: true };
}

/** Envia um texto simples pela sessão. Devolve o id da mensagem (como a Zernio faz). */
export async function openwaSendText(chatId: string, text: string): Promise<
  { ok: true; messageId: string } | { ok: false; status: number; error: string }
> {
  if (!openwaConfigured()) return { ok: false, status: 503, error: 'Canal WhatsApp Business não configurado.' };
  const res = await openwaFetch('/messages/send-text', {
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

import { createHmac, timingSafeEqual } from 'node:crypto';
import { openwaConfigured, openwaSessionFetch } from '@/lib/server/openwa';
import type { GatewayCallState } from '@/lib/calls/gateway-types';

/**
 * Ligação de voz do WhatsApp não oficial: o gateway (rotas `/test-call`) liga pela própria conexão da sessão
 * e troca o áudio por HTTP. Ele aceita uma ligação por vez e a rota de áudio dele não confere qual é, por isso
 * o CRM entrega a quem ligou um token curto e só repassa o áudio daquela ligação.
 */

/** 60 s tocando + 3 min de conversa (limites do gateway), com folga. */
const TOKEN_TTL_MS = 5 * 60_000;
/** Por quanto tempo vale a conferência de qual ligação está no ar, para não consultar a cada pacote de áudio. */
const CURRENT_TTL_MS = 2_000;

type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export interface CallClaims {
  callId: string;
  sessionId: string;
  userId: string;
  exp: number;
}

function sign(payload: string): string {
  return createHmac('sha256', `live-call:${process.env.OPENWA_API_KEY ?? ''}`).update(payload).digest('base64url');
}

export function createCallToken(claims: Omit<CallClaims, 'exp'>): string {
  const payload = Buffer.from(JSON.stringify({ ...claims, exp: Date.now() + TOKEN_TTL_MS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** O token desta pessoa, se for legítimo e ainda valer. */
export function verifyCallToken(token: string | null, userId: string): CallClaims | null {
  const [payload, signature] = (token ?? '').split('.');
  if (!openwaConfigured() || !payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as CallClaims;
    return claims.userId === userId && claims.exp > Date.now() ? claims : null;
  } catch {
    return null;
  }
}

function explain(status: number, message: string): string {
  if (status === 409) return 'Já existe uma ligação em andamento neste gateway. Espere terminar.';
  if (status === 404) return 'A ligação está desligada no gateway.';
  if (/not on WhatsApp/i.test(message)) return 'Este número não está no WhatsApp.';
  if (/Baileys/i.test(message)) return 'Este número usa um motor que não faz ligação.';
  return message || 'Não foi possível completar a ligação.';
}

async function request<T>(sessionId: string, path: string, body?: unknown): Promise<Result<T>> {
  let res: Response;
  try {
    res = await openwaSessionFetch(sessionId, `/test-call${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, status: 502, error: 'O gateway do WhatsApp não respondeu.' };
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const message = typeof data?.message === 'string' ? data.message : '';
    return { ok: false, status: res.status, error: explain(res.status, message) };
  }
  return { ok: true, data: (await res.json()) as T };
}

type StateAnswer = { call: GatewayCallState | null };

export const openwaCallStatus = (sessionId: string) => request<StateAnswer>(sessionId, '');
export const openwaCallStart = (sessionId: string, number: string) => request<StateAnswer>(sessionId, '', { number });
export const openwaCallHangup = (sessionId: string) => request<StateAnswer>(sessionId, '/hangup', {});
export const openwaCallAudio = (sessionId: string, mic: string, cursor: number) =>
  request<{ audio: string; cursor: number }>(sessionId, '/audio', { mic, cursor });

const current = new Map<string, { callId: string | null; expiresAt: number }>();

/** Se a ligação do token ainda é a que está no gateway (outra pode ter começado depois). */
export async function isCurrentCall(claims: CallClaims): Promise<boolean> {
  let entry = current.get(claims.sessionId);
  if (!entry || entry.expiresAt <= Date.now() || entry.callId !== claims.callId) {
    const status = await openwaCallStatus(claims.sessionId);
    if (!status.ok) return false;
    entry = { callId: status.data.call?.id ?? null, expiresAt: Date.now() + CURRENT_TTL_MS };
    current.set(claims.sessionId, entry);
  }
  return entry.callId === claims.callId;
}

/** Telefone (só dígitos) de uma conversa individual, ou null quando não dá para saber. */
export async function openwaPhoneOfChat(sessionId: string, chatId: string): Promise<string | null> {
  const [user, server] = chatId.split('@');
  let phone: string | null = server === 'c.us' || server === 's.whatsapp.net' ? user : null;
  if (server === 'lid') {
    try {
      const res = await openwaSessionFetch(sessionId, `/contacts/${encodeURIComponent(chatId)}/phone`, {
        signal: AbortSignal.timeout(10_000),
      });
      const data = res.ok ? ((await res.json()) as { phone?: unknown }) : null;
      phone = typeof data?.phone === 'string' ? data.phone.replace(/\D/g, '') : null;
    } catch {
      return null;
    }
  }
  return phone && /^[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

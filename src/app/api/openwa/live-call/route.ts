import { isCurrentCall, openwaCallAudio, openwaCallHangup, openwaCallStatus, verifyCallToken } from '@/lib/server/openwa-call';
import { createClient } from '@/lib/supabase/server';

/**
 * Ligação já iniciada: estado (GET), áudio (POST) e desligar (DELETE). Roda várias vezes por segundo, então
 * não repete a guarda completa: login e aprovação vêm do middleware, e o token prova qual ligação é sua.
 */
async function claimsOf(req: Request) {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  return data?.claims?.sub ? verifyCallToken(req.headers.get('x-call-token'), data.claims.sub) : null;
}

const denied = () => Response.json({ error: 'Ligação não encontrada.' }, { status: 403 });
const replaced = () => Response.json({ error: 'Esta ligação já terminou.' }, { status: 410 });

export async function GET(req: Request) {
  const claims = await claimsOf(req);
  if (!claims) return denied();
  const result = await openwaCallStatus(claims.sessionId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const call = result.data.call;
  return call?.id === claims.callId ? Response.json({ data: { call } }) : replaced();
}

export async function POST(req: Request) {
  const claims = await claimsOf(req);
  if (!claims) return denied();
  const body = (await req.json().catch(() => null)) as { mic?: unknown; cursor?: unknown } | null;
  const { mic, cursor } = body ?? {};
  if (typeof mic !== 'string' || mic.length > 90_000 || !Number.isInteger(cursor) || (cursor as number) < 0) {
    return Response.json({ error: 'Áudio inválido.' }, { status: 400 });
  }
  if (!(await isCurrentCall(claims))) return replaced();
  const result = await openwaCallAudio(claims.sessionId, mic, cursor as number);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ data: result.data });
}

export async function DELETE(req: Request) {
  const claims = await claimsOf(req);
  if (!claims) return denied();
  const status = await openwaCallStatus(claims.sessionId);
  // Só desliga a própria ligação.
  if (status.ok && status.data.call?.id === claims.callId) await openwaCallHangup(claims.sessionId);
  return Response.json({ data: { ok: true } });
}

import { requireAdmin } from '@/lib/server/access';
import {
  openwaConfigured,
  openwaDeleteSession,
  openwaLogout,
  openwaQrCode,
  openwaSessionStatus,
  openwaStart,
} from '@/lib/server/openwa';

type Ctx = { params: Promise<{ sessionId: string }> };

/** Estado de uma instância + QR code quando aplicável. */
export async function GET(_req: Request, ctx: Ctx) {
  const access = await requireAdmin();
  if (access instanceof Response) return access;
  if (!openwaConfigured()) return Response.json({ configured: false });

  const { sessionId } = await ctx.params;
  const session = await openwaSessionStatus(sessionId);
  if (!session) {
    return Response.json(
      { configured: true, error: 'Não foi possível falar com o WhatsApp Business agora.' },
      { status: 502 },
    );
  }
  const needsQr = session.status === 'qr_ready' || session.status === 'initializing';
  const qr = needsQr ? await openwaQrCode(sessionId) : null;
  return Response.json({ configured: true, ...session, qr });
}

/** Ações sobre a instância: reconectar (gera QR novo) ou desconectar. */
export async function POST(req: Request, ctx: Ctx) {
  const access = await requireAdmin();
  if (access instanceof Response) return access;
  if (!openwaConfigured()) {
    return Response.json({ error: 'Canal WhatsApp Business não configurado.' }, { status: 503 });
  }
  const { sessionId } = await ctx.params;

  let action: unknown;
  try {
    action = ((await req.json()) as { action?: unknown })?.action;
  } catch {
    return Response.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }

  if (action === 'start') {
    const result = await openwaStart(sessionId);
    if (!result.ok) return Response.json({ error: result.error }, { status: 502 });
    return Response.json({ ok: true });
  }
  if (action === 'logout') {
    const result = await openwaLogout(sessionId);
    if (!result.ok) return Response.json({ error: result.error }, { status: 502 });
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Ação desconhecida.', code: 'invalid_field_value' }, { status: 400 });
}

/** Preferências da instância: mostrar ou não os grupos nas conversas. */
export async function PATCH(req: Request, ctx: Ctx) {
  const access = await requireAdmin();
  if (access instanceof Response) return access;
  const { sessionId } = await ctx.params;

  let showGroups: unknown;
  try {
    showGroups = ((await req.json()) as { showGroups?: unknown })?.showGroups;
  } catch {
    return Response.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }
  if (typeof showGroups !== 'boolean') {
    return Response.json({ error: 'Informe se os grupos aparecem.', code: 'invalid_field_value' }, { status: 400 });
  }

  const { data, error } = await access.db
    .from('openwa_instances')
    .update({ show_groups: showGroups })
    .eq('session_id', sessionId)
    .select('session_id');
  if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });
  if (!data?.length) return Response.json({ error: 'Instância não encontrada.' }, { status: 404 });

  return Response.json({ ok: true, showGroups });
}

/** Apaga a instância: no OpenWA e no banco. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const access = await requireAdmin();
  if (access instanceof Response) return access;
  if (!openwaConfigured()) {
    return Response.json({ error: 'Canal WhatsApp Business não configurado.' }, { status: 503 });
  }
  const { sessionId } = await ctx.params;

  const result = await openwaDeleteSession(sessionId);
  if (!result.ok) return Response.json({ error: result.error }, { status: 502 });

  const { error } = await access.db.from('openwa_instances').delete().eq('session_id', sessionId);
  if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });

  return Response.json({ ok: true });
}

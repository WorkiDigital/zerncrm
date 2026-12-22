import { getAccess } from '@/lib/server/access';
import {
  openwaConfigured,
  openwaDeleteSession,
  openwaLogout,
  openwaQrCode,
  openwaSessionStatus,
  openwaStart,
} from '@/lib/server/openwa';

async function requireAdmin() {
  const access = await getAccess();
  if (access instanceof Response) return access;
  if (access.member.role !== 'admin') {
    return Response.json({ error: 'Só administradores veem essa tela.' }, { status: 403 });
  }
  return null;
}

/** Estado da sessão do canal "WhatsApp Business" (OpenWA) + QR code quando aplicável. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  if (!openwaConfigured()) return Response.json({ configured: false });

  const session = await openwaSessionStatus();
  if (!session) {
    return Response.json(
      { configured: true, error: 'Não foi possível falar com o WhatsApp Business agora.' },
      { status: 502 },
    );
  }
  const needsQr = session.status === 'qr_ready' || session.status === 'initializing';
  const qr = needsQr ? await openwaQrCode() : null;
  return Response.json({ configured: true, ...session, qr });
}

/** Ações sobre a sessão: reconectar (gera QR novo), desconectar ou apagar de vez. */
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!openwaConfigured()) {
    return Response.json({ error: 'Canal WhatsApp Business não configurado.' }, { status: 503 });
  }

  let action: unknown;
  try {
    action = ((await req.json()) as { action?: unknown })?.action;
  } catch {
    return Response.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }

  if (action === 'start') {
    const result = await openwaStart();
    if (!result.ok) return Response.json({ error: result.error }, { status: 502 });
    return Response.json({ ok: true });
  }
  if (action === 'logout') {
    const result = await openwaLogout();
    if (!result.ok) return Response.json({ error: result.error }, { status: 502 });
    return Response.json({ ok: true });
  }
  if (action === 'delete') {
    const result = await openwaDeleteSession();
    if (!result.ok) return Response.json({ error: result.error }, { status: 502 });
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Ação desconhecida.', code: 'invalid_field_value' }, { status: 400 });
}

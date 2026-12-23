import { requireAdmin } from '@/lib/server/access';
import { openwaConfigured, openwaCreateSession } from '@/lib/server/openwa';

/** Lista as instâncias do canal WhatsApp Business (OpenWA) cadastradas. */
export async function GET() {
  const access = await requireAdmin();
  if (access instanceof Response) return access;

  if (!openwaConfigured()) return Response.json({ configured: false, instances: [] });

  const { data, error } = await access.db
    .from('openwa_instances')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });

  const instances = (data ?? []).map((row) => ({
    session_id: row.session_id,
    name: row.name,
    created_at: row.created_at,
    show_groups: row.show_groups !== false,
  }));
  return Response.json({ configured: true, instances });
}

/** Cria uma instância nova: abre a sessão no OpenWA e guarda a referência no banco. */
export async function POST(req: Request) {
  const access = await requireAdmin();
  if (access instanceof Response) return access;
  if (!openwaConfigured()) {
    return Response.json({ error: 'Canal WhatsApp Business não configurado.' }, { status: 503 });
  }

  let name: unknown;
  try {
    name = ((await req.json()) as { name?: unknown })?.name;
  } catch {
    return Response.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }
  if (typeof name !== 'string' || !name.trim()) {
    return Response.json({ error: 'Dê um nome para a instância.', code: 'invalid_field_value' }, { status: 400 });
  }
  const trimmed = name.trim().slice(0, 60);

  const created = await openwaCreateSession(trimmed);
  if (!created.ok) return Response.json({ error: created.error }, { status: 502 });

  const { error } = await access.db
    .from('openwa_instances')
    .insert({ session_id: created.sessionId, name: trimmed });
  if (error) return Response.json({ error: error.message, code: 'db_error' }, { status: 500 });

  return Response.json({ sessionId: created.sessionId, name: trimmed });
}

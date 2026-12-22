import { requireAdmin } from '@/lib/server/access';
import { openwaConnectionInfo, openwaTestConnection } from '@/lib/server/openwa';

export async function GET(req: Request) {
  const access = await requireAdmin();
  if (access instanceof Response) return access;
  const info = openwaConnectionInfo();
  if (new URL(req.url).searchParams.get('test') !== '1') return Response.json(info);
  const connected = await openwaTestConnection();
  return Response.json({ ...info, connected });
}

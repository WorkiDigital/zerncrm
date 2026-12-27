import { getAccess, platformOfAccount } from '@/lib/server/access';
import { listInstagramPosts, NO_COMMENTS_ACCESS } from '@/lib/server/instagram-posts';
import { hasApiKey, missingKeyResponse } from '@/lib/server/zernio';

/** Publicações para escolher no começo de um fluxo. Só administrador, como os fluxos. */
export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const access = await getAccess();
  if (access instanceof Response) return access;
  if (access.member.role !== 'admin') return Response.json({ error: 'Só administradores mexem nos fluxos.' }, { status: 403 });
  const params = new URL(req.url).searchParams;
  const accountId = params.get('accountId') ?? '';
  if (!accountId || (await platformOfAccount(accountId)) !== 'instagram') return Response.json({ error: 'Escolha uma conta do Instagram.' }, { status: 400 });
  const page = await listInstagramPosts(accountId, 24, params.get('cursor') || undefined);
  if (page === 'denied') return Response.json({ error: NO_COMMENTS_ACCESS }, { status: 502 });
  return page ? Response.json(page) : Response.json({ error: 'Não foi possível carregar os posts agora.' }, { status: 502 });
}

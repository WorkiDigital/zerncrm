import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ getAccess: vi.fn(), platformOfAccount: vi.fn() }));
vi.mock('@/lib/server/access', () => access);
import { GET } from '@/app/api/instagram/posts/route';

const upstream = vi.fn();
const get = (qs = 'accountId=IG') => GET(new Request(`https://crm.test/api/instagram/posts?${qs}`));

describe('posts do Instagram para o começo do fluxo', () => {
  beforeEach(() => {
    process.env.ZERNIO_API_KEY = 'zrk_fake';
    vi.stubGlobal('fetch', upstream.mockReset());
    access.getAccess.mockResolvedValue({ member: { role: 'admin' } });
    access.platformOfAccount.mockResolvedValue('instagram');
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('só administrador, e só conta do Instagram; barrado, não chama a Zernio', async () => {
    access.getAccess.mockResolvedValueOnce({ member: { role: 'member' } });
    expect((await get()).status).toBe(403);
    access.platformOfAccount.mockResolvedValueOnce('whatsapp');
    expect((await get()).status).toBe(400);
    expect((await get('')).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
  it('devolve o que a tela usa e o código da próxima página', async () => {
    upstream.mockResolvedValue(Response.json({
      data: [
        { id: '1', content: 'Linha um\nlinha dois', permalink: 'https://instagram.com/p/x', picture: 'https://cdn/x.jpg', createdTime: '2026-12-22T13:02:55.000Z', likeCount: 3 },
        { id: 'AD:instagram', isAd: true, content: 'Nome do anúncio' },
      ],
      pagination: { hasMore: true, nextCursor: 'abc' },
    }));
    expect(await (await get('accountId=IG&cursor=c1')).json()).toEqual({
      posts: [{ id: '1', caption: 'Linha um linha dois', url: 'https://instagram.com/p/x', image: 'https://cdn/x.jpg', at: '2026-12-22T13:02:55.000Z' }], next: 'abc',
    });
    expect(String(upstream.mock.calls[0][0])).toContain('/v1/inbox/comments?accountId=IG&platform=instagram&limit=24&cursor=c1');
  });
  it('Zernio fora do ar: erro claro', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    upstream.mockResolvedValue(new Response('', { status: 503 }));
    expect((await get()).status).toBe(502);
    upstream.mockResolvedValue(new Response('', { status: 403 }));
    expect(await (await get()).json()).toEqual({ error: expect.stringContaining('área de comentários') });
  });
});

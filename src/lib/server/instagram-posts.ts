import type { InstagramPost } from '@/lib/flows/types';
import { zernioFetch } from '@/lib/server/zernio';

/**
 * Publicações da conta no Instagram, das mais novas para as mais antigas, inclusive as feitas fora da Zernio. Null: não deu para ler.
 * Vem da lista de comentários, que mostra também post sem comentário: `/accounts/{id}/posts` pede uma área que a chave do CRM não tem.
 */
export async function listInstagramPosts(accountId: string, limit = 24, cursor?: string): Promise<{ posts: InstagramPost[]; next: string | null } | null> {
  const query = new URLSearchParams({ accountId, platform: 'instagram', limit: String(limit), ...(cursor ? { cursor } : {}) });
  const res = await zernioFetch(`/v1/inbox/comments?${query}`);
  if (!res.ok) {
    console.error('posts do Instagram: a Zernio respondeu', res.status);
    return null;
  }
  const body = (await res.json()) as {
    data?: { id?: string; content?: string; permalink?: string | null; picture?: string | null; createdTime?: string; isAd?: boolean }[];
    pagination?: { hasMore?: boolean; nextCursor?: string | null };
  };
  return {
    posts: (body.data ?? []).flatMap((p) =>
      p.id && !p.isAd ? [{ id: p.id, caption: (p.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), url: p.permalink ?? '', image: p.picture ?? '', at: p.createdTime ?? '' }] : [],
    ),
    next: (body.pagination?.hasMore && body.pagination.nextCursor) || null,
  };
}

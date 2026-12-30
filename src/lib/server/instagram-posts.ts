import type { InstagramPost } from '@/lib/flows/types';
import { zernioFetch } from '@/lib/server/zernio';

/** A chave da Zernio usada pelo CRM não tem a área de comentários. Responder comentário e listar posts dependem dela. */
export const NO_COMMENTS_ACCESS = 'A chave da Zernio usada pelo CRM não tem a área de comentários (Engagement) ligada. Troque a chave para escolher posts e responder comentários.';

/**
 * Publicações da conta no Instagram, das mais novas para as mais antigas, inclusive as feitas fora da Zernio. `denied`: a chave não pode; null: não deu para ler agora.
 * Vem da lista de comentários, que mostra também post sem comentário: assim basta a mesma área que o bloco Responder comentário já pede.
 */
export async function listInstagramPosts(accountId: string, limit = 24, cursor?: string): Promise<{ posts: InstagramPost[]; next: string | null } | 'denied' | null> {
  const query = new URLSearchParams({ accountId, platform: 'instagram', limit: String(limit), ...(cursor ? { cursor } : {}) });
  const res = await zernioFetch(`/v1/inbox/comments?${query}`);
  if (!res.ok) {
    console.error('posts do Instagram: a Zernio respondeu', res.status);
    return res.status === 403 ? 'denied' : null;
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

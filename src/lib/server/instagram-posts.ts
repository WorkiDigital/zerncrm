import type { InstagramPost } from '@/lib/flows/types';
import { zernioFetch } from '@/lib/server/zernio';

/** Publicações da conta no Instagram, das mais novas para as mais antigas, inclusive as feitas fora da Zernio. Null: a Zernio não respondeu. */
export async function listInstagramPosts(accountId: string, limit = 24, cursor?: string): Promise<{ posts: InstagramPost[]; next: string | null } | null> {
  const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
  const res = await zernioFetch(`/v1/accounts/${encodeURIComponent(accountId)}/posts?${query}`);
  if (!res.ok) return null;
  const body = (await res.json()) as {
    posts?: { id?: string; message?: string; permalink?: string; picture?: string; createdTime?: string; mediaType?: string }[];
    pagination?: { hasMore?: boolean; nextCursor?: string | null };
  };
  return {
    posts: (body.posts ?? []).flatMap((p) =>
      p.id ? [{ id: p.id, caption: (p.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), url: p.permalink ?? '', image: p.picture ?? '', at: p.createdTime ?? '' }] : [],
    ),
    next: (body.pagination?.hasMore && body.pagination.nextCursor) || null,
  };
}

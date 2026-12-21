import { guardConversation } from '@/lib/server/access';
import { hasApiKey, missingKeyResponse, proxy } from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'read', req);
  if (denied) return denied;
  return proxy({
    req,
    path: `/v1/inbox/conversations/${encodeURIComponent(conversationId)}`,
    query: ['accountId'],
  });
}

// Upstream archive/update is PUT (PATCH would 405).
export async function PUT(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'send', req);
  if (denied) return denied;
  return proxy({
    req,
    path: `/v1/inbox/conversations/${encodeURIComponent(conversationId)}`,
    method: 'PUT',
    jsonBody: true,
  });
}

import { guardConversation } from '@/lib/server/access';
import { hasApiKey, missingKeyResponse, proxy } from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string; messageId: string }> };

async function messagePath(ctx: Ctx): Promise<string> {
  const { conversationId, messageId } = await ctx.params;
  return `/v1/inbox/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`;
}

async function denyUnlessSender(ctx: Ctx, req: Request): Promise<Response | null> {
  const { conversationId } = await ctx.params;
  return guardConversation(conversationId, 'send', req);
}

export async function PATCH(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const denied = await denyUnlessSender(ctx, req);
  if (denied) return denied;
  return proxy({ req, path: await messagePath(ctx), method: 'PATCH', jsonBody: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const denied = await denyUnlessSender(ctx, req);
  if (denied) return denied;
  return proxy({ req, path: await messagePath(ctx), method: 'DELETE', query: ['accountId'] });
}

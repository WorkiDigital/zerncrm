import { guardConversation } from '@/lib/server/access';
import { openwaSessionIdOf } from '@/lib/server/openwa';
import { hasApiKey, missingKeyResponse, proxy } from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string; messageId: string }> };

async function reactionsPath(ctx: Ctx): Promise<string> {
  const { conversationId, messageId } = await ctx.params;
  return `/v1/inbox/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`;
}

async function denyUnlessSender(ctx: Ctx, req: Request): Promise<Response | null> {
  const { conversationId } = await ctx.params;
  return guardConversation(conversationId, 'send', req);
}

/** Reagir a mensagem ainda não existe no WhatsApp Business (OpenWA). */
const NOT_SUPPORTED = Response.json(
  { error: 'Reagir a mensagem ainda não tem suporte no WhatsApp Business.', code: 'not_supported' },
  { status: 501 },
);

export async function POST(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const denied = await denyUnlessSender(ctx, req);
  if (denied) return denied;
  const body = await req.clone().json().catch(() => null) as { accountId?: unknown } | null;
  if (typeof body?.accountId === 'string' && openwaSessionIdOf(body.accountId)) return NOT_SUPPORTED;
  return proxy({ req, path: await reactionsPath(ctx), method: 'POST', jsonBody: true });
}

// Upstream takes accountId as a QUERY param on DELETE (no body).
export async function DELETE(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const denied = await denyUnlessSender(ctx, req);
  if (denied) return denied;
  const accountId = new URL(req.url).searchParams.get('accountId');
  if (accountId && openwaSessionIdOf(accountId)) return NOT_SUPPORTED;
  return proxy({ req, path: await reactionsPath(ctx), method: 'DELETE', query: ['accountId'] });
}

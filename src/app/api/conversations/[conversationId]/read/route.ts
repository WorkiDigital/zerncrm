import { guardConversation } from '@/lib/server/access';
import { openwaSessionIdOf } from '@/lib/server/openwa';
import { hasApiKey, missingKeyResponse, proxy } from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'read', req);
  if (denied) return denied;

  // WhatsApp Business (OpenWA): sem confirmação de leitura por enquanto — não dá erro, só não faz nada.
  let body: unknown;
  try {
    body = await req.clone().json();
  } catch {
    body = null;
  }
  const accountId = (body as { accountId?: unknown } | null)?.accountId;
  if (typeof accountId === 'string' && openwaSessionIdOf(accountId)) {
    return Response.json({ ok: true });
  }

  return proxy({
    req,
    path: `/v1/inbox/conversations/${encodeURIComponent(conversationId)}/read`,
    method: 'POST',
    jsonBody: true,
  });
}

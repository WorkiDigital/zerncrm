import { guardConversation } from '@/lib/server/access';
import { openwaCreateCallLink, openwaSessionIdOf } from '@/lib/server/openwa';
import { hasApiKey, missingKeyResponse } from '@/lib/server/zernio';

type Ctx = { params: Promise<{ conversationId: string }> };

/**
 * Link de chamada de voz/vídeo do WhatsApp: só existe no canal não oficial (OpenWA). A API
 * oficial (Zernio) não tem como iniciar uma chamada.
 */
export async function POST(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'send', req);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Corpo JSON inválido', code: 'invalid_field_value' }, { status: 400 });
  }
  const { accountId, type } = (body as { accountId?: unknown; type?: unknown } | null) ?? {};
  const openwaSession = typeof accountId === 'string' ? openwaSessionIdOf(accountId) : null;
  if (!openwaSession) {
    return Response.json(
      { error: 'Link de chamada só está disponível no WhatsApp Business.', code: 'invalid_field_value' },
      { status: 400 },
    );
  }
  const callType = type === 'video' ? 'video' : 'audio';

  const result = await openwaCreateCallLink(openwaSession, callType);
  if (!result.ok) {
    return Response.json({ error: result.error, code: 'upstream_error' }, { status: result.status });
  }
  return Response.json({ data: { link: result.link } });
}

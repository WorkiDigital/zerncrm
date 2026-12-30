import { getAccess, guardConversation } from '@/lib/server/access';
import { openwaSessionIdOf } from '@/lib/server/openwa';
import { createCallToken, openwaCallStart, openwaPhoneOfChat } from '@/lib/server/openwa-call';

type Ctx = { params: Promise<{ conversationId: string }> };

/**
 * Liga de verdade para o contato de uma conversa do WhatsApp não oficial. O número sai da própria conversa
 * (nunca do navegador), então só se liga para quem a pessoa já pode atender.
 */
export async function POST(req: Request, ctx: Ctx) {
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'send', req);
  if (denied) return denied;
  const access = await getAccess();
  if (access instanceof Response) return access;

  const body = (await req.json().catch(() => null)) as { accountId?: unknown } | null;
  const session = typeof body?.accountId === 'string' ? openwaSessionIdOf(body.accountId) : null;
  if (!session || !/^[\w-]+$/.test(session)) {
    return Response.json({ error: 'Ligação só está disponível no WhatsApp não oficial.' }, { status: 400 });
  }
  const phone = await openwaPhoneOfChat(session, conversationId);
  if (!phone) {
    return Response.json({ error: 'Não foi possível descobrir o telefone deste contato.' }, { status: 422 });
  }

  const started = await openwaCallStart(session, phone);
  if (!started.ok) return Response.json({ error: started.error }, { status: started.status });
  const call = started.data.call;
  if (!call || call.status === 'ended') {
    return Response.json({ error: 'A ligação falhou antes de tocar. Tente de novo.' }, { status: 502 });
  }
  const token = createCallToken({ callId: call.id, sessionId: session, userId: access.member.user_id });
  return Response.json({ data: { call, token } });
}

import { canSend, seesAllLeads } from '@/lib/crm-access';
import type { TeamMember } from '@/lib/crm-types';
import { createClient } from '@/lib/supabase/server';

type Db = Awaited<ReturnType<typeof createClient>>;

export interface Access {
  db: Db;
  member: TeamMember;
}

function deny(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** Quem está chamando a rota (sessão do Supabase) e a linha dele na equipe. Só pessoas aprovadas passam. */
export async function getAccess(): Promise<Access | Response> {
  const db = await createClient();
  const { data: userData } = await db.auth.getUser();
  if (!userData.user) return deny(401, 'Sessão expirada. Entre de novo.');
  const { data } = await db.from('team_members').select('*').eq('user_id', userData.user.id).maybeSingle();
  const member = data as TeamMember | null;
  if (!member || !member.approved) return deny(403, 'Seu acesso ainda não foi aprovado.');
  return { db, member };
}

/**
 * Confere o que a pessoa pode fazer com uma conversa. `send` exige a permissão de enviar mensagens;
 * quem só vê os próprios leads só chega nas conversas dos leads em que é o responsável.
 * Devolve uma resposta de erro para ser retornada, ou null quando está liberado.
 */
export async function guardConversation(conversationId: string | null, need: 'read' | 'send'): Promise<Response | null> {
  const access = await getAccess();
  if (access instanceof Response) return access;
  const { db, member } = access;
  if (need === 'send' && !canSend(member)) {
    return deny(403, 'Você não tem permissão para enviar mensagens.');
  }
  if (conversationId && !seesAllLeads(member)) {
    // A regra de leads do banco já esconde os de outros responsáveis.
    const { data } = await db.from('leads').select('id').eq('conversation_id', conversationId).limit(1);
    if (!data?.length) return deny(403, 'Esta conversa pertence a outro responsável.');
  }
  return null;
}

/** Só enviar (sem conversa específica): nova conversa, ligação, bloqueio. */
export async function guardSend(): Promise<Response | null> {
  return guardConversation(null, 'send');
}

/** Ids de conversa que a pessoa pode ver, ou null se ela vê todas. */
export async function visibleConversationIds(): Promise<Set<string> | null | Response> {
  const access = await getAccess();
  if (access instanceof Response) return access;
  if (seesAllLeads(access.member)) return null;
  const { data } = await access.db.from('leads').select('conversation_id').limit(5000);
  return new Set((data ?? []).map((r: { conversation_id: string }) => r.conversation_id));
}

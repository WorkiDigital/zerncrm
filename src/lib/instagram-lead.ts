import type { Lead } from './crm-types';
import { formatPhonePretty } from './format';
import type { Conversation } from './types';

/** Como o contato aparece: telefone no WhatsApp, @usuário no Instagram, vazio se não houver nenhum. */
export function leadContact(lead: Pick<Lead, 'phone' | 'username' | 'platform'>): string {
  if (lead.phone) return formatPhonePretty(lead.phone);
  if (lead.platform === 'instagram' && lead.username) return `@${lead.username.replace(/^@/, '')}`;
  return '';
}

/** Nome para mostrar no card e na ficha: nome, senão o contato, senão "Sem nome". */
export function leadName(lead: Pick<Lead, 'name' | 'phone' | 'username' | 'platform'>): string {
  return lead.name?.trim() || leadContact(lead) || 'Sem nome';
}

function handleOf(conv: Pick<Conversation, 'participantUsername'>): string | null {
  const raw = conv.participantUsername?.trim().replace(/^@/, '');
  return raw ? raw : null;
}

/** Nome do contato do Instagram: o nome do perfil, senão o @usuário. */
export function instagramName(conv: Pick<Conversation, 'participantName' | 'participantUsername'>): string | null {
  const name = conv.participantName?.trim();
  if (name) return name;
  const handle = handleOf(conv);
  return handle ? `@${handle}` : null;
}

/** Linha da tabela `leads` para uma conversa do Direct enviada ao pipeline (sem telefone). */
export function instagramLeadRow(
  conv: Conversation,
  opts: { stageId: string; ownerId: string | null },
): Record<string, unknown> {
  return {
    account_id: conv.accountId,
    conversation_id: conv.id,
    platform: 'instagram',
    name: instagramName(conv),
    phone: null,
    username: handleOf(conv),
    stage_id: opts.stageId,
    owner_id: opts.ownerId,
    source: {},
    form_answers: {},
    last_message: conv.lastMessage?.slice(0, 500) ?? null,
    last_message_at: conv.updatedTime || null,
    picture_url: conv.participantPicture ?? null,
  };
}

/** Linha da tabela `leads` para qualquer conversa enviada à mão. No WhatsApp, `manual` libera a entrada. */
export function manualLeadRow(
  conv: Conversation,
  opts: { stageId: string; ownerId: string | null },
): Record<string, unknown> {
  if (conv.platform === 'instagram') return instagramLeadRow(conv, opts);
  const phone = conv.participantUsername?.trim() || null;
  return {
    ...instagramLeadRow(conv, opts),
    platform: 'whatsapp',
    name: conv.participantName?.trim() || null,
    phone,
    username: phone,
    source: { manual: true },
  };
}

/** O que muda num lead do Instagram quando a conversa anda: última mensagem, nome e foto. */
export function instagramRefresh(conv: Conversation): Record<string, unknown> {
  const name = instagramName(conv);
  return {
    last_message: conv.lastMessage?.slice(0, 500) ?? null,
    last_message_at: conv.updatedTime || null,
    ...(name ? { name } : {}),
    ...(handleOf(conv) ? { username: handleOf(conv) } : {}),
    ...(conv.participantPicture ? { picture_url: conv.participantPicture } : {}),
  };
}

/** O lead do Instagram já está em dia com a conversa? */
export function instagramLeadFresh(
  row: { last_message_at: string | null; picture_url: string | null },
  conv: Pick<Conversation, 'updatedTime' | 'participantPicture'>,
): boolean {
  const photoChanged = !!conv.participantPicture && conv.participantPicture !== row.picture_url;
  const sameTime = new Date(row.last_message_at ?? 0).getTime() === new Date(conv.updatedTime).getTime();
  return !photoChanged && sameTime;
}

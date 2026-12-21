import type { TeamMember } from '@/lib/crm-types';

/** Permissões que um admin liga ou desliga por pessoa. Admin ignora todas. */
export type PermissionKey =
  | 'only_own_leads'
  | 'can_send_messages'
  | 'can_move_leads'
  | 'can_view_results'
  | 'can_see_whatsapp'
  | 'can_see_instagram';

export interface PermissionDef {
  key: PermissionKey;
  label: string;
  hint: string;
}

export const PERMISSIONS: PermissionDef[] = [
  {
    key: 'can_send_messages',
    label: 'Enviar mensagens',
    hint: 'Responder conversas e mandar templates.',
  },
  {
    key: 'can_move_leads',
    label: 'Mover etapa e fechar negócio',
    hint: 'Mudar o lead de etapa e marcar ganho ou perdido.',
  },
  {
    key: 'can_view_results',
    label: 'Ver o Dashboard e valores em R$',
    hint: 'Página Dashboard e o valor dos negócios.',
  },
  {
    key: 'only_own_leads',
    label: 'Ver só os próprios leads',
    hint: 'Enxerga apenas os leads em que é o responsável.',
  },
];

/** Canais que o admin libera por pessoa. */
export const CHANNEL_PERMISSIONS: (PermissionDef & { platform: 'whatsapp' | 'instagram' })[] = [
  { key: 'can_see_whatsapp', platform: 'whatsapp', label: 'WhatsApp', hint: 'Conversas e leads do WhatsApp.' },
  { key: 'can_see_instagram', platform: 'instagram', label: 'Instagram (Direct)', hint: 'Conversas e leads do Direct.' },
];

export type PermissionSet = Record<PermissionKey, boolean>;

/** Padrão de quem entra: faz tudo, vê todos os leads. */
export const DEFAULT_PERMISSIONS: PermissionSet = {
  only_own_leads: false,
  can_send_messages: true,
  can_move_leads: true,
  can_view_results: true,
  can_see_whatsapp: true,
  can_see_instagram: true,
};

type Person = Pick<TeamMember, 'role' | 'approved'> & Partial<PermissionSet>;

function isAdmin(m: Person | null | undefined): boolean {
  return !!m && m.approved && m.role === 'admin';
}

export function canSend(m: Person | null | undefined): boolean {
  return !!m && m.approved && (isAdmin(m) || m.can_send_messages !== false);
}

export function canMove(m: Person | null | undefined): boolean {
  return !!m && m.approved && (isAdmin(m) || m.can_move_leads !== false);
}

export function canViewResults(m: Person | null | undefined): boolean {
  return !!m && m.approved && (isAdmin(m) || m.can_view_results !== false);
}

/** Vê todos os leads (admin, ou quem não foi limitado aos próprios). */
export function seesAllLeads(m: Person | null | undefined): boolean {
  return !!m && m.approved && (isAdmin(m) || m.only_own_leads !== true);
}

/** A pessoa vê este canal? Admin vê todos; canal desconhecido não é liberado. */
export function canSeeChannel(m: Person | null | undefined, platform: string | null | undefined): boolean {
  if (!m || !m.approved) return false;
  if (isAdmin(m)) return true;
  if (platform === 'whatsapp') return m.can_see_whatsapp !== false;
  if (platform === 'instagram') return m.can_see_instagram !== false;
  return false;
}

/** Vê todos os canais do CRM (admin, ou quem não foi limitado). */
export function seesAllChannels(m: Person | null | undefined): boolean {
  return canSeeChannel(m, 'whatsapp') && canSeeChannel(m, 'instagram');
}

/** Nome para mostrar: nome cadastrado, senão a parte do e-mail antes do @. */
export function memberName(m: { full_name?: string | null; email: string }): string {
  const name = m.full_name?.trim();
  if (name) return name;
  return m.email.split('@')[0] || m.email;
}

/** Resumo curto das restrições de uma pessoa, para a lista da equipe. */
export function restrictionSummary(m: Person): string[] {
  if (isAdmin(m)) return [];
  const out: string[] = [];
  if (m.only_own_leads === true) out.push('só os próprios leads');
  if (m.can_send_messages === false) out.push('não envia mensagens');
  if (m.can_move_leads === false) out.push('não move etapa');
  if (m.can_view_results === false) out.push('sem Dashboard');
  if (m.can_see_whatsapp === false) out.push('sem WhatsApp');
  if (m.can_see_instagram === false) out.push('sem Instagram');
  return out;
}

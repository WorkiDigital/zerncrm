import { memberName } from './crm-access';
import { NO_CAMPAIGN, textMatches } from './crm-filters';
import { formatDueLabel } from './crm-format';
import type { Lead } from './crm-types';
import type { DateType } from './date-types';
import { leadName } from './instagram-lead';

/** Colunas pelas quais a lista de contatos ordena. */
export type ContactSortKey = 'name' | 'stage' | 'owner' | 'value' | 'last_message' | 'created';

export interface ContactSort {
  key: ContactSortKey;
  dir: 'asc' | 'desc';
}

export const DEFAULT_CONTACT_SORT: ContactSort = { key: 'last_message', dir: 'desc' };

export type TagMode = 'and' | 'or';

export interface ContactFilters {
  query: string;
  /** 'all', 'none' (sem responsável) ou o id de uma pessoa. */
  owner: string;
  /** Etiquetas escolhidas (vazio = qualquer). */
  tagIds: string[];
  /** 'or' = tem alguma das etiquetas; 'and' = tem todas. */
  tagMode: TagMode;
  /** '' = qualquer, NO_CAMPAIGN = sem rastreio, ou o nome da campanha. */
  campaign: string;
  /** '' = qualquer etapa (inclusive Matriculado e Perdido). */
  stageId: string;
  /** '' = qualquer canal, 'whatsapp' ou 'instagram'. */
  platform: string;
  /** '' = qualquer conta; senão o _id da conta (ex.: WhatsApp oficial vs WhatsApp Business). */
  account: string;
}

export const EMPTY_CONTACT_FILTERS: ContactFilters = {
  query: '',
  owner: 'all',
  tagIds: [],
  tagMode: 'or',
  campaign: '',
  stageId: '',
  platform: '',
  account: '',
};

export const PAGE_SIZES = [25, 50, 100] as const;

export interface ContactContext {
  /** Etiquetas de cada lead (id e nome). */
  tagsByLead: Map<string, { id: string; name: string }[]>;
  /** Posição de cada etapa no funil, para ordenar por etapa. */
  stagePosition: Map<string, number>;
  /** Nome de cada pessoa da equipe, para ordenar por responsável. */
  ownerNames: Map<string, string>;
}

export function contactMatches(lead: Lead, f: ContactFilters, ctx: Pick<ContactContext, 'tagsByLead'>): boolean {
  const tags = ctx.tagsByLead.get(lead.id) ?? [];
  if (!textMatches(lead, f.query.trim(), tags.map((t) => t.name))) return false;
  if (f.owner === 'none' ? lead.owner_id !== null : f.owner !== 'all' && lead.owner_id !== f.owner) return false;
  if (f.tagIds.length > 0) {
    const has = (id: string) => tags.some((t) => t.id === id);
    if (f.tagMode === 'and' ? !f.tagIds.every(has) : !f.tagIds.some(has)) return false;
  }
  if (f.campaign && (lead.source?.campaignName || NO_CAMPAIGN) !== f.campaign) return false;
  if (f.stageId && lead.stage_id !== f.stageId) return false;
  if (f.platform && lead.platform !== f.platform) return false;
  if (f.account && lead.account_id !== f.account) return false;
  return true;
}

/** Quantos filtros (fora a busca por texto) estão ligados. */
export function activeContactFilterCount(f: ContactFilters): number {
  return (
    (f.owner !== 'all' ? 1 : 0) +
    (f.tagIds.length > 0 ? 1 : 0) +
    (f.campaign ? 1 : 0) +
    (f.stageId ? 1 : 0) +
    (f.platform ? 1 : 0) +
    (f.account ? 1 : 0)
  );
}

type SortValue = string | number | null;

function sortValue(lead: Lead, key: ContactSortKey, ctx: ContactContext): SortValue {
  switch (key) {
    case 'name':
      return leadName(lead).toLocaleLowerCase('pt-BR');
    case 'stage':
      return ctx.stagePosition.get(lead.stage_id) ?? null;
    case 'owner':
      return lead.owner_id ? (ctx.ownerNames.get(lead.owner_id)?.toLocaleLowerCase('pt-BR') ?? null) : null;
    case 'value':
      return lead.deal_value;
    case 'last_message':
      return lead.last_message_at ? Date.parse(lead.last_message_at) : null;
    case 'created':
      return Date.parse(lead.created_at);
  }
}

/** Ordena sem mexer na lista original. Quem não tem o valor (sem responsável, sem valor...) fica sempre no fim. */
export function sortContacts(leads: Lead[], sort: ContactSort, ctx: ContactContext): Lead[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...leads].sort((a, b) => {
    const va = sortValue(a, sort.key, ctx);
    const vb = sortValue(b, sort.key, ctx);
    if (va === null && vb !== null) return 1;
    if (vb === null && va !== null) return -1;
    if (va !== null && vb !== null && va !== vb) {
      return (typeof va === 'string' && typeof vb === 'string' ? va.localeCompare(vb, 'pt-BR') : (va as number) - (vb as number)) * sign;
    }
    // Empate: o mais recente primeiro, e o id para a ordem não pular entre renderizações.
    return Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);
  });
}

export function paginate<T>(items: T[], page: number, size: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages };
}

/** "Reunião hoje 10:30", "Evento 16/01" ou vazio quando o lead não tem data marcada. */
export function scheduledLabel(lead: Lead, type: DateType | undefined, now: Date = new Date()): string {
  if (!lead.call_at) return '';
  return `${type?.name ?? 'Call'} ${formatDueLabel(lead.call_at, now, type?.date_only ?? false)}`;
}

export function ownerNameMap(team: { user_id: string; full_name?: string | null; email: string }[]): Map<string, string> {
  return new Map(team.map((m) => [m.user_id, memberName(m)]));
}

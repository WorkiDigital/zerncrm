import type { Lead } from './crm-types';
import { dueState } from './crm-format';
import { freeWindow, matchesWindowFilter, type WindowFilter } from './free-window';
import { matchesRadarFilter, radarState, type RadarFilter } from './radar';

export interface LeadFilters {
  query: string;
  /** 'all', 'none' (sem responsável) or a user id. */
  owner: string;
  /** '' for any tag. */
  tagId: string;
  /** '' for any, NO_CAMPAIGN for leads without a tracked campaign, or a campaign name. */
  campaign: string;
  /** Last message is from the lead and nobody answered yet. */
  waiting: boolean;
  /** Next action is already late. */
  overdue: boolean;
  /** Janela grátis da Meta: '' (qualquer), aberta, fechando em 24 h ou aguardando a 1ª resposta. */
  window: WindowFilter;
  /** Radar: '' (qualquer), esperando nossa resposta, esfriando ou crítico. */
  radar: RadarFilter;
}

export const NO_CAMPAIGN = '__none__';

export const EMPTY_FILTERS: LeadFilters = {
  query: '',
  owner: 'all',
  tagId: '',
  campaign: '',
  waiting: false,
  overdue: false,
  window: '',
  radar: '',
};

export interface FilterContext {
  /** Tag ids and names of each lead. */
  tagsByLead: Map<string, { id: string; name: string }[]>;
  /** Ids of stages that are still in progress (waiting and overdue only make sense there). */
  openStageIds: Set<string>;
  now?: Date;
}

export function textMatches(lead: Lead, query: string, tagNames: string[]): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  const digits = query.replace(/\D/g, '');
  const haystack = [lead.name, lead.username, lead.source?.campaignName, ...tagNames, ...Object.values(lead.form_answers ?? {})]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (haystack.includes(needle)) return true;
  return digits.length >= 3 && (lead.phone ?? '').replace(/\D/g, '').includes(digits);
}

export function leadMatches(lead: Lead, f: LeadFilters, ctx: FilterContext): boolean {
  const tags = ctx.tagsByLead.get(lead.id) ?? [];
  if (!textMatches(lead, f.query.trim(), tags.map((t) => t.name))) return false;
  if (f.owner === 'none' ? lead.owner_id !== null : f.owner !== 'all' && lead.owner_id !== f.owner) return false;
  if (f.tagId && !tags.some((t) => t.id === f.tagId)) return false;
  if (f.campaign) {
    const campaign = lead.source?.campaignName || NO_CAMPAIGN;
    if (campaign !== f.campaign) return false;
  }
  const open = ctx.openStageIds.has(lead.stage_id);
  if (f.waiting && !(open && (lead.last_direction === 'incoming' || lead.team_called_at))) return false;
  if (f.overdue && !(open && dueState(lead.next_action_at, ctx.now) === 'overdue')) return false;
  if (f.window && !(open && matchesWindowFilter(freeWindow(lead, ctx.now), f.window))) return false;
  if (f.radar && !(open && matchesRadarFilter(radarState(lead, ctx.now), f.radar))) return false;
  return true;
}

/** How many filters (besides the text search) are on. */
export function activeFilterCount(f: LeadFilters): number {
  return (
    (f.owner !== 'all' ? 1 : 0) +
    (f.tagId ? 1 : 0) +
    (f.campaign ? 1 : 0) +
    (f.waiting ? 1 : 0) +
    (f.overdue ? 1 : 0) +
    (f.window ? 1 : 0) +
    (f.radar ? 1 : 0)
  );
}

export function campaignOptions(leads: Lead[]): string[] {
  return [...new Set(leads.map((l) => l.source?.campaignName).filter((c): c is string => !!c))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
}

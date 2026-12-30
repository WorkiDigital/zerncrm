import { formatBRL } from './crm-format';
import { formatDuration } from './crm-metrics';
import type { Lead, LeadEvent, PipelineStage } from './crm-types';
import type { DateType } from './date-types';

export type JourneyTone = 'neutral' | 'good' | 'bad' | 'warn';

export interface JourneyItem {
  id: string;
  at: string;
  title: string;
  detail?: string;
  tone: JourneyTone;
}

const secsBetween = (from: string, to: string) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 1000;

/** Chronological story of a lead: arrival, messages, stage changes with time spent, actions and closing. */
export function buildJourney(
  lead: Lead,
  events: LeadEvent[],
  stages: PipelineStage[],
  who: (userId: string | null) => string,
  now: Date = new Date(),
  dateType?: DateType,
): JourneyItem[] {
  const stage = (id: string | null) => stages.find((s) => s.id === id);
  const items: JourneyItem[] = [];

  const campaign = lead.source?.campaignName;
  items.push({
    id: 'created',
    at: lead.created_at,
    title: 'Lead chegou',
    detail: campaign ? `Campanha: ${campaign}` : 'Sem campanha rastreada',
    tone: 'neutral',
  });

  if (lead.first_inbound_at) {
    items.push({ id: 'first-in', at: lead.first_inbound_at, title: 'Lead escreveu', tone: 'neutral' });
  }
  if (lead.first_reply_at && lead.first_inbound_at && lead.first_reply_at >= lead.first_inbound_at) {
    const secs = secsBetween(lead.first_inbound_at, lead.first_reply_at);
    items.push({
      id: 'first-reply',
      at: lead.first_reply_at,
      title: 'Primeira resposta',
      detail: `Respondemos em ${formatDuration(secs)}`,
      tone: secs <= 300 ? 'good' : secs > 3600 ? 'warn' : 'neutral',
    });
  }
  if (lead.engaged_at) {
    items.push({ id: 'engaged', at: lead.engaged_at, title: 'Lead voltou a escrever', tone: 'good' });
  }

  const changes = events
    .filter((e) => e.kind === 'stage_change')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  let previousAt = lead.created_at;
  for (const ev of changes) {
    const to = stage(ev.to_stage_id);
    const parts = [`Ficou ${formatDuration(secsBetween(previousAt, ev.created_at))} em ${stage(ev.from_stage_id)?.name ?? '—'}`];
    if (ev.reason) parts.push(`Motivo: ${ev.reason}`);
    if (ev.value !== null && ev.value !== undefined) parts.push(formatBRL(ev.value));
    parts.push(who(ev.user_id));
    items.push({
      id: ev.id,
      at: ev.created_at,
      title: `${stage(ev.from_stage_id)?.name ?? '—'} → ${to?.name ?? '—'}`,
      detail: parts.join(' · '),
      tone: to?.kind === 'won' ? 'good' : to?.kind === 'lost' ? 'bad' : 'neutral',
    });
    previousAt = ev.created_at;
  }

  for (const ev of events) {
    if (ev.kind === 'next_action') {
      items.push({ id: ev.id, at: ev.created_at, title: `Próxima ação: ${ev.reason ?? ''}`, detail: who(ev.user_id), tone: 'neutral' });
    } else if (ev.kind === 'next_action_done') {
      items.push({ id: ev.id, at: ev.created_at, title: `Ação concluída: ${ev.reason ?? ''}`, detail: who(ev.user_id), tone: 'good' });
    }
  }
  if (lead.call_at) {
    items.push({
      id: 'call',
      at: lead.call_at,
      title: new Date(lead.call_at) > now ? `Agendado: ${dateType?.name ?? 'Call'}` : (dateType?.name ?? 'Call'),
      tone: 'neutral',
    });
  }

  items.sort((a, b) => a.at.localeCompare(b.at));

  const current = stage(lead.stage_id);
  if (current?.kind === 'open') {
    items.push({
      id: 'now',
      at: now.toISOString(),
      title: `Agora: ${current.name}`,
      detail: `Há ${formatDuration(secsBetween(lead.stage_changed_at, now.toISOString()))} nesta etapa${
        lead.last_direction === 'incoming' || lead.team_called_at ? ' · lead aguardando resposta' : ''
      }`,
      tone: lead.last_direction === 'incoming' || lead.team_called_at ? 'warn' : 'neutral',
    });
  }
  return items;
}

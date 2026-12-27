import type { Lead } from './crm-types';

/**
 * Radar de conversas: aponta leads em andamento que precisam de atenção pelo tempo parado.
 *  - "called": o robô chamou a equipe e ninguém respondeu. A mensagem do robô não conta como resposta.
 *  - "waiting": a última mensagem é do lead e nós ainda não respondemos.
 *  - "cooling": a última mensagem é nossa e o lead não voltou a escrever (esfriando).
 * Só usa o sentido e o horário da última mensagem, que o CRM já guarda em cada lead.
 */
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Lead esperando nossa resposta: atenção a partir de 1 h e crítico a partir de 24 h. */
export const WAITING_ATTENTION_MS = HOUR;
export const WAITING_LATE_MS = DAY;
/** O robô prometeu uma pessoa: avisa na hora e fica crítico depois de 1 h. */
export const CALLED_LATE_MS = HOUR;
/** Lead que parou de responder: atenção a partir de 2 dias e crítico a partir de 7 dias. */
export const COOLING_ATTENTION_MS = 2 * DAY;
export const COOLING_LATE_MS = 7 * DAY;

export type RadarLevel = 'attention' | 'late';
export type RadarState = { kind: 'called' | 'waiting' | 'cooling'; level: RadarLevel; since: Date; ms: number } | null;

export type RadarFilter = '' | 'waiting' | 'cooling' | 'late';

type RadarLead = Pick<Lead, 'last_direction' | 'last_message_at' | 'team_called_at'>;

export function radarState(lead: RadarLead, now: Date = new Date()): RadarState {
  const called = Date.parse(lead.team_called_at ?? '');
  if (!Number.isNaN(called)) {
    const ms = Math.max(0, now.getTime() - called);
    return { kind: 'called', level: ms >= CALLED_LATE_MS ? 'late' : 'attention', since: new Date(called), ms };
  }
  if (!lead.last_direction || !lead.last_message_at) return null;
  const since = new Date(lead.last_message_at);
  if (Number.isNaN(since.getTime())) return null;
  const ms = Math.max(0, now.getTime() - since.getTime());
  if (lead.last_direction === 'incoming') {
    if (ms < WAITING_ATTENTION_MS) return null;
    return { kind: 'waiting', level: ms >= WAITING_LATE_MS ? 'late' : 'attention', since, ms };
  }
  if (ms < COOLING_ATTENTION_MS) return null;
  return { kind: 'cooling', level: ms >= COOLING_LATE_MS ? 'late' : 'attention', since, ms };
}

/** "40 min", "3 h", "2 d". */
export function formatElapsed(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / MIN))} min`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  return `${Math.floor(ms / DAY)} d`;
}

export type RadarTone = 'amber' | 'red';

export function describeRadar(state: RadarState): { text: string; tone: RadarTone; title: string } | null {
  if (!state) return null;
  const elapsed = formatElapsed(state.ms);
  const tone: RadarTone = state.level === 'late' ? 'red' : 'amber';
  if (state.kind === 'called')
    return { text: `Chamou a equipe há ${elapsed}`, tone, title: `O robô passou esta pessoa para a equipe há ${elapsed} e ninguém respondeu ainda.` };
  return state.kind === 'waiting'
    ? {
        text: `Espera há ${elapsed}`,
        tone,
        title: `O lead escreveu há ${elapsed} e ainda não recebeu resposta.`,
      }
    : {
        text: `Esfriando · ${elapsed}`,
        tone,
        title: `A nossa mensagem tem ${elapsed} e o lead não voltou a escrever.`,
      };
}

export function matchesRadarFilter(state: RadarState, filter: RadarFilter): boolean {
  if (!filter) return true;
  if (!state) return false;
  if (filter === 'late') return state.level === 'late';
  return state.kind === filter || (filter === 'waiting' && state.kind === 'called');
}

export interface RadarCounts {
  waiting: number;
  cooling: number;
  late: number;
}

/** Conta os leads de cada grupo. Só entram leads em etapas em andamento. */
export function radarCounts(leads: Lead[], openStageIds: Set<string>, now: Date = new Date()): RadarCounts {
  const counts: RadarCounts = { waiting: 0, cooling: 0, late: 0 };
  for (const lead of leads) {
    if (!openStageIds.has(lead.stage_id)) continue;
    const state = radarState(lead, now);
    if (!state) continue;
    counts[state.kind === 'called' ? 'waiting' : state.kind] += 1;
    if (state.level === 'late') counts.late += 1;
  }
  return counts;
}

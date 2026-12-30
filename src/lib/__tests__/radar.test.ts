import { describe, expect, it } from 'vitest';
import type { Lead } from '../crm-types';
import {
  describeRadar,
  formatElapsed,
  matchesRadarFilter,
  radarCounts,
  radarState,
} from '../radar';

const now = new Date('2026-01-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const lead = (over: Partial<Lead> = {}): Lead =>
  ({
    id: 'l1',
    stage_id: 'open1',
    last_direction: 'incoming',
    last_message_at: ago(2 * HOUR),
    ...over,
  }) as Lead;

describe('radarState', () => {
  it('is null without direction or time', () => {
    expect(radarState({ last_direction: null, last_message_at: ago(DAY) }, now)).toBeNull();
    expect(radarState({ last_direction: 'incoming', last_message_at: null }, now)).toBeNull();
    expect(radarState({ last_direction: 'incoming', last_message_at: 'lixo' }, now)).toBeNull();
  });

  it('does not flag a lead that wrote less than 1 h ago', () => {
    expect(radarState(lead({ last_message_at: ago(59 * MIN) }), now)).toBeNull();
  });

  it('flags a lead waiting for us: attention from 1 h, late from 24 h', () => {
    expect(radarState(lead({ last_message_at: ago(HOUR) }), now)).toMatchObject({ kind: 'waiting', level: 'attention' });
    expect(radarState(lead({ last_message_at: ago(DAY - 1) }), now)).toMatchObject({ kind: 'waiting', level: 'attention' });
    expect(radarState(lead({ last_message_at: ago(DAY) }), now)).toMatchObject({ kind: 'waiting', level: 'late' });
  });

  it('flags a cooling lead only after 2 days, late after 7', () => {
    const ours = { last_direction: 'outgoing' as const };
    expect(radarState(lead({ ...ours, last_message_at: ago(2 * DAY - 1) }), now)).toBeNull();
    expect(radarState(lead({ ...ours, last_message_at: ago(2 * DAY) }), now)).toMatchObject({ kind: 'cooling', level: 'attention' });
    expect(radarState(lead({ ...ours, last_message_at: ago(7 * DAY) }), now)).toMatchObject({ kind: 'cooling', level: 'late' });
  });

  it('never goes negative when the clock is behind the message', () => {
    const future = new Date(now.getTime() + HOUR).toISOString();
    expect(radarState(lead({ last_message_at: future }), now)).toBeNull();
  });
});

describe('formatElapsed and describeRadar', () => {
  it('formats minutes, hours and days', () => {
    expect(formatElapsed(30 * 1000)).toBe('1 min');
    expect(formatElapsed(40 * MIN)).toBe('40 min');
    expect(formatElapsed(5 * HOUR + 59 * MIN)).toBe('5 h');
    expect(formatElapsed(3 * DAY + 5 * HOUR)).toBe('3 d');
  });

  it('describes waiting and cooling with the right tone', () => {
    expect(describeRadar(null)).toBeNull();
    expect(describeRadar(radarState(lead({ last_message_at: ago(3 * HOUR) }), now))).toMatchObject({
      text: 'Espera há 3 h',
      tone: 'amber',
    });
    expect(describeRadar(radarState(lead({ last_message_at: ago(2 * DAY) }), now))).toMatchObject({
      text: 'Espera há 2 d',
      tone: 'red',
    });
    expect(
      describeRadar(radarState(lead({ last_direction: 'outgoing', last_message_at: ago(3 * DAY) }), now)),
    ).toMatchObject({ text: 'Esfriando · 3 d', tone: 'amber' });
  });
});

describe('matchesRadarFilter', () => {
  const waiting = radarState(lead({ last_message_at: ago(2 * HOUR) }), now);
  const waitingLate = radarState(lead({ last_message_at: ago(2 * DAY) }), now);
  const cooling = radarState(lead({ last_direction: 'outgoing', last_message_at: ago(3 * DAY) }), now);
  const coolingLate = radarState(lead({ last_direction: 'outgoing', last_message_at: ago(8 * DAY) }), now);

  it('accepts everything with no filter', () => {
    expect(matchesRadarFilter(null, '')).toBe(true);
  });

  it('rejects leads outside the radar when a filter is on', () => {
    for (const f of ['waiting', 'cooling', 'late'] as const) expect(matchesRadarFilter(null, f)).toBe(false);
  });

  it('separates waiting, cooling and late', () => {
    expect(matchesRadarFilter(waiting, 'waiting')).toBe(true);
    expect(matchesRadarFilter(waiting, 'cooling')).toBe(false);
    expect(matchesRadarFilter(waiting, 'late')).toBe(false);
    expect(matchesRadarFilter(cooling, 'cooling')).toBe(true);
    expect(matchesRadarFilter(cooling, 'waiting')).toBe(false);
    expect(matchesRadarFilter(waitingLate, 'late')).toBe(true);
    expect(matchesRadarFilter(coolingLate, 'late')).toBe(true);
    expect(matchesRadarFilter(coolingLate, 'cooling')).toBe(true);
  });
});

describe('radarCounts', () => {
  it('counts only open stages', () => {
    const leads = [
      lead({ id: 'a', last_message_at: ago(2 * HOUR) }),
      lead({ id: 'b', last_message_at: ago(2 * DAY) }),
      lead({ id: 'c', last_direction: 'outgoing', last_message_at: ago(3 * DAY) }),
      lead({ id: 'd', last_direction: 'outgoing', last_message_at: ago(9 * DAY) }),
      lead({ id: 'e', stage_id: 'won1', last_message_at: ago(5 * DAY) }),
      lead({ id: 'f', last_message_at: ago(10 * MIN) }),
    ];
    expect(radarCounts(leads, new Set(['open1']), now)).toEqual({ waiting: 2, cooling: 2, late: 2 });
  });
});

describe('robô chamou a equipe', () => {
  it('conta e filtra junto com quem espera resposta', () => {
    const now = new Date('2026-12-27T15:00:00Z');
    const called = { stage_id: 'S', team_called_at: '2026-12-27T14:50:00Z', last_direction: 'outgoing', last_message_at: '2026-12-27T14:50:01Z' } as never;
    expect(radarCounts([called], new Set(['S']), now)).toEqual({ waiting: 1, cooling: 0, late: 0 });
    expect(matchesRadarFilter(radarState(called, now), 'waiting')).toBe(true);
    expect(matchesRadarFilter(radarState(called, now), 'cooling')).toBe(false);
  });
});

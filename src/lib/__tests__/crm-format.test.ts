import { describe, expect, it } from 'vitest';
import { formatDateTimePt, timeAgoPt } from '../crm-format';

const now = new Date('2026-12-19T12:00:00Z');

describe('timeAgoPt', () => {
  it('formats recent times', () => {
    expect(timeAgoPt('2026-12-19T11:59:40Z', now)).toBe('agora');
    expect(timeAgoPt('2026-12-19T11:55:00Z', now)).toBe('5 min');
    expect(timeAgoPt('2026-12-19T09:00:00Z', now)).toBe('3 h');
    expect(timeAgoPt('2026-12-17T12:00:00Z', now)).toBe('2 d');
  });

  it('handles empty and invalid input', () => {
    expect(timeAgoPt(null, now)).toBe('');
    expect(timeAgoPt('nope', now)).toBe('');
  });
});

it('no servidor, que roda em UTC, a data sai no horário de Brasília', () => {
  expect(formatDateTimePt('2026-12-26T19:18:34Z')).toBe('26/12, 16:18');
  expect(formatDateTimePt('2026-12-27T01:00:00Z')).toBe('26/12, 22:00');
  expect(timeAgoPt('2026-12-05T01:00:00Z', now)).toBe('04/12');
});

import { describe, expect, it } from 'vitest';
import { bucketLabel, formatDuration, pct, pctLabel, periodRange } from '../crm-metrics';

describe('periodRange', () => {
  // 2026-12-20 02:00Z is still 19/12 23:00 in Brazil.
  const now = new Date('2026-12-20T02:00:00Z');

  it('uses the Brazilian calendar day', () => {
    const r = periodRange('7d', now);
    expect(r.to).toBe('2026-12-20T03:00:00.000Z');
    expect(r.from).toBe('2026-12-13T03:00:00.000Z');
    expect(r.bucket).toBe('day');
  });

  it('hoje e ontem usam o dia de Brasília', () => {
    const today = periodRange('today', now);
    expect(today.from).toBe('2026-12-19T03:00:00.000Z');
    expect(today.to).toBe('2026-12-20T03:00:00.000Z');
    const yesterday = periodRange('yesterday', now);
    expect(yesterday.from).toBe('2026-12-18T03:00:00.000Z');
    expect(yesterday.to).toBe('2026-12-19T03:00:00.000Z');
    expect(yesterday.bucket).toBe('day');
  });

  it('starts the month on the 1st (Brazil time) and buckets long ranges', () => {
    expect(periodRange('month', now).from).toBe('2026-12-01T03:00:00.000Z');
    expect(periodRange('90d', now).bucket).toBe('week');
    expect(periodRange('all', now).bucket).toBe('month');
  });
});

describe('formatDuration', () => {
  it('formats minutes, hours and days in Portuguese', () => {
    expect(formatDuration(30)).toBe('menos de 1 min');
    expect(formatDuration(180)).toBe('3 min');
    expect(formatDuration(7500)).toBe('2 h 5 min');
    expect(formatDuration(7200)).toBe('2 h');
    expect(formatDuration(129_600)).toBe('1,5 dias');
    expect(formatDuration(null)).toBe('—');
  });
});

describe('pct', () => {
  it('rounds and guards a zero base', () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(1, 0)).toBeNull();
    expect(pctLabel(1, 0)).toBe('—');
    expect(pctLabel(1, 2)).toBe('50%');
  });
});

describe('bucketLabel', () => {
  it('shortens dates and months', () => {
    expect(bucketLabel('2026-12-19', 'day')).toBe('19/12');
    expect(bucketLabel('2026-12-01', 'month')).toBe('dez/26');
  });
});

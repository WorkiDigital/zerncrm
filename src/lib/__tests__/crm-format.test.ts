import { describe, expect, it } from 'vitest';
import { timeAgoPt } from '../crm-format';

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

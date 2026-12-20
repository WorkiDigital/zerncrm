import { describe, expect, it } from 'vitest';
import { computeMessageStats } from '../message-stats';

const m = (direction: 'incoming' | 'outgoing', createdAt: string) => ({ direction, createdAt });

describe('computeMessageStats', () => {
  it('finds first inbound, first reply and the return after it', () => {
    const s = computeMessageStats([
      m('outgoing', '2026-01-01T10:10:00Z'),
      m('incoming', '2026-01-01T10:00:00Z'),
      m('incoming', '2026-01-01T10:20:00Z'),
    ]);
    expect(s.first_inbound_at).toBe('2026-01-01T10:00:00Z');
    expect(s.first_reply_at).toBe('2026-01-01T10:10:00Z');
    expect(s.engaged_at).toBe('2026-01-01T10:20:00Z');
    expect(s.last_direction).toBe('incoming');
  });

  it('has no reply or engagement when only the lead wrote', () => {
    const s = computeMessageStats([m('incoming', '2026-01-01T10:00:00Z')]);
    expect(s.first_reply_at).toBeNull();
    expect(s.engaged_at).toBeNull();
    expect(s.last_direction).toBe('incoming');
  });

  it('ignores our outbound messages sent before the lead ever wrote', () => {
    const s = computeMessageStats([
      m('outgoing', '2026-01-01T09:00:00Z'),
      m('incoming', '2026-01-01T10:00:00Z'),
    ]);
    expect(s.first_reply_at).toBeNull();
  });

  it('is empty without messages and honors an explicit last direction', () => {
    expect(computeMessageStats([]).last_direction).toBeNull();
    expect(computeMessageStats([m('incoming', '2026-01-01T10:00:00Z')], 'outgoing').last_direction).toBe(
      'outgoing',
    );
  });
});

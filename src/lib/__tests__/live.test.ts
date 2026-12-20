import { describe, expect, it } from 'vitest';
import { conversationsSignature } from '../live';

describe('conversationsSignature', () => {
  const a = { id: 'a', updatedTime: '2026-01-01T10:00:00Z' };
  const b = { id: 'b', updatedTime: '2026-01-01T09:00:00Z' };

  it('is stable for the same list', () => {
    expect(conversationsSignature([a, b])).toBe(conversationsSignature([a, b]));
  });

  it('changes with a new message, a new conversation or a new order', () => {
    const base = conversationsSignature([a, b]);
    expect(conversationsSignature([{ ...a, updatedTime: '2026-01-01T10:05:00Z' }, b])).not.toBe(base);
    expect(conversationsSignature([{ id: 'c', updatedTime: '2026-01-01T11:00:00Z' }, a, b])).not.toBe(base);
    expect(conversationsSignature([b, a])).not.toBe(base);
  });

  it('only looks at the newest 20', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: String(i), updatedTime: 't' }));
    const changedTail = many.map((c, i) => (i === 24 ? { ...c, updatedTime: 'x' } : c));
    expect(conversationsSignature(changedTail)).toBe(conversationsSignature(many));
  });
});

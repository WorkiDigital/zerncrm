import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearInbox, readInbox, writeInbox } from '@/lib/inbox-cache';
import type { Conversation } from '@/lib/types';

const conv = (id: number) => ({ id: String(id) }) as Conversation;

beforeEach(() => {
  const store: Record<string, unknown> = {};
  Object.defineProperties(store, {
    getItem: { value: (k: string) => (store[k] as string) ?? null },
    setItem: { value: (k: string, v: string) => void (store[k] = v) },
    removeItem: { value: (k: string) => void delete store[k] },
  });
  vi.stubGlobal('localStorage', store);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('lista guardada no aparelho', () => {
  it('guarda no máximo 50 por filtro e apaga tudo ao sair', () => {
    writeInbox('a', Array.from({ length: 80 }, (_, i) => conv(i)));
    expect(readInbox('a')).toHaveLength(50);
    expect(readInbox('b')).toBeNull();
    clearInbox();
    expect(readInbox('a')).toBeNull();
  });

  it('não usa lista com mais de um dia', () => {
    vi.useFakeTimers();
    writeInbox('a', [conv(1)]);
    vi.advanceTimersByTime(25 * 60 * 60_000);
    expect(readInbox('a')).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { floatToPcm16, pcm16ToFloat } from '@/lib/calls/pcm16';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('OPENWA_BASE_URL', 'https://openwa.example');
  vi.stubEnv('OPENWA_API_KEY', 'test-key');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const load = () => import('@/lib/server/openwa-call');
const claims = { callId: 'c1', sessionId: 's1', userId: 'u1' };

describe('token da ligação', () => {
  it('vale só para quem ligou, sem alteração e dentro do prazo', async () => {
    vi.useFakeTimers();
    const { createCallToken, verifyCallToken } = await load();
    const token = createCallToken(claims);
    expect(verifyCallToken(token, 'u1')).toMatchObject(claims);
    expect(verifyCallToken(token, 'u2')).toBeNull();
    expect(verifyCallToken(`x${token}`, 'u1')).toBeNull();
    expect(verifyCallToken(null, 'u1')).toBeNull();
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(verifyCallToken(token, 'u1')).toBeNull();
  });

  it('não dá acesso à ligação que começou depois', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ call: { id: 'c2', status: 'active' } })));
    const { isCurrentCall } = await load();
    expect(await isCurrentCall({ ...claims, exp: Date.now() + 1000 })).toBe(false);
  });
});

describe('telefone da conversa', () => {
  it('lê @c.us direto, resolve @lid no gateway e recusa o que não é telefone', async () => {
    const fetchMock = vi.fn(async () => Response.json({ phone: '5585999999999' }));
    vi.stubGlobal('fetch', fetchMock);
    const { openwaPhoneOfChat } = await load();
    expect(await openwaPhoneOfChat('s1', '5585988887777@c.us')).toBe('5585988887777');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await openwaPhoneOfChat('s1', '123456@lid')).toBe('5585999999999');
    expect(await openwaPhoneOfChat('s1', '123-456@g.us')).toBeNull();
  });
});

describe('áudio PCM 16 bits', () => {
  it('vai e volta', () => {
    const back = pcm16ToFloat(floatToPcm16(Float32Array.from([0, 0.5, -0.5, 1, -1])));
    [0, 0.5, -0.5, 1, -1].forEach((v, i) => expect(back[i]).toBeCloseTo(v, 3));
  });
});

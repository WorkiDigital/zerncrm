import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('OPENWA_BASE_URL', 'https://gateway.example');
  vi.stubEnv('OPENWA_API_KEY', 'test-secret');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Gateway status', () => {
  it('never returns key, URL credentials or query parameters', async () => {
    vi.stubEnv('OPENWA_BASE_URL', 'https://user:private@gateway.example/private?secret=value');
    const { openwaConnectionInfo } = await import('@/lib/server/openwa');
    expect(openwaConnectionInfo()).toEqual({ configured: true, origin: 'https://gateway.example', hasKey: true });
  });
  it('authenticates the session list without following redirects', async () => {
    const mock = vi.fn(async () => Response.json({ sessions: [] }));
    vi.stubGlobal('fetch', mock);
    const { openwaTestConnection } = await import('@/lib/server/openwa');
    expect(await openwaTestConnection()).toBe(true);
    expect(mock).toHaveBeenCalledWith('https://gateway.example/api/sessions', expect.objectContaining({ redirect: 'error', headers: expect.any(Headers) }));
    expect(new Headers((mock.mock.calls as unknown as [string, RequestInit][])[0][1].headers).get('X-API-Key')).toBe('test-secret');
  });
  it('does not treat an HTML page or failed authentication as a successful connection', async () => {
    const mock = vi.fn().mockResolvedValueOnce(new Response('HTML', { status: 200 })).mockResolvedValueOnce(new Response('', { status: 401 }));
    vi.stubGlobal('fetch', mock);
    const { openwaTestConnection } = await import('@/lib/server/openwa');
    expect(await openwaTestConnection()).toBe(false);
    expect(await openwaTestConnection()).toBe(false);
  });
});

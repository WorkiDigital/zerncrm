import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout, zernioFetch, ZERNIO_TIMEOUT_MS } from '@/lib/server/zernio';

/** fetch falso que só termina quando recebe o sinal de cancelamento. */
function hangingFetch() {
  return vi.fn((_url: string, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  });
}

describe('fetchWithTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('devolve a resposta da Zernio quando ela chega a tempo', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok', { status: 200 })));
    const res = await fetchWithTimeout('https://exemplo.test/a');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok');
  });

  it('vira um 504 em JSON quando a Zernio não responde no prazo', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const pending = fetchWithTimeout('https://exemplo.test/lento', {}, 5_000);
    await vi.advanceTimersByTimeAsync(5_000);
    const res = await pending;
    expect(res.status).toBe(504);
    expect(res.ok).toBe(false);
    const body = (await res.json()) as { code: string; error: string };
    expect(body.code).toBe('upstream_timeout');
    expect(body.error).toMatch(/demorou/);
  });

  it('usa 30 s por padrão', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const pending = fetchWithTimeout('https://exemplo.test/lento');
    await vi.advanceTimersByTimeAsync(ZERNIO_TIMEOUT_MS - 1);
    let done = false;
    void pending.then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).status).toBe(504);
  });

  it('não cancela o corpo depois que os cabeçalhos chegaram', async () => {
    let received: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        received = init?.signal ?? undefined;
        return new Response('video', { status: 200 });
      }),
    );
    const res = await fetchWithTimeout('https://exemplo.test/midia', {}, 1_000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(received?.aborted).toBe(false);
    expect(await res.text()).toBe('video');
  });

  it('mantém o erro quando quem chamou cancelou por conta própria', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const mine = new AbortController();
    const pending = fetchWithTimeout('https://exemplo.test/x', { signal: mine.signal }, 5_000);
    const assertion = expect(pending).rejects.toThrow();
    mine.abort();
    await assertion;
  });

  it('repassa erros de rede sem esconder', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    await expect(fetchWithTimeout('https://exemplo.test/x')).rejects.toThrow('fetch failed');
  });
});

describe('zernioFetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('manda a chave no cabeçalho e não guarda cache', async () => {
    vi.stubEnv('ZERNIO_API_KEY', 'chave-de-teste');
    const spy = vi.fn(async (...args: [string, RequestInit?]) => {
      void args;
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', spy);
    await zernioFetch('/v1/inbox/conversations');
    const init = spy.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer chave-de-teste');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

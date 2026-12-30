import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/access', () => ({ guardConversation: async () => null }));
vi.mock('@/lib/server/flows', () => ({ humanReplied: async () => {} }));
vi.mock('@/lib/server/ledger', () => ({ recordSent: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));

const chatId = '5511000000001@c.us';
const calls: { path: string; body: unknown }[] = [];

beforeEach(() => {
  vi.resetModules();
  calls.length = 0;
  vi.stubEnv('OPENWA_BASE_URL', 'https://openwa.example');
  vi.stubEnv('OPENWA_API_KEY', 'test-key');
  vi.stubEnv('ZERNIO_API_KEY', 'zrk_fake');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const rawBody = init?.body;
      const body = typeof rawBody === 'string' ? JSON.parse(rawBody) : undefined;
      calls.push({ path: url.pathname, body });
      if (url.pathname.endsWith('/calls/link')) return Response.json({ link: 'https://call.whatsapp.com/voice/abc' });
      return Response.json({ messageId: 'wa-sent-1' });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('envio de mídia pelo WhatsApp Business (OpenWA)', () => {
  it('manda um documento como base64 pro endpoint certo, sem tocar a Zernio', async () => {
    const { POST } = await import('@/app/api/conversations/[conversationId]/messages/route');
    const form = new FormData();
    form.append('accountId', 'openwa:s1');
    form.append('attachment', new File([new Uint8Array([1, 2, 3])], 'contrato.pdf', { type: 'application/pdf' }));
    const req = new Request(`https://crm.example/x`, { method: 'POST', body: form });

    const res = await POST(req, { params: Promise.resolve({ conversationId: chatId }) });
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown).toMatchObject({ data: { messageId: 'wa-sent-1' } });

    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/api/sessions/s1/messages/send-document');
    expect(calls[0].body).toMatchObject({ chatId, filename: 'contrato.pdf', mimetype: 'application/pdf' });
    expect(typeof (calls[0].body as { base64: string }).base64).toBe('string');
  });

  it('nota de voz gravada vira áudio em PTT', async () => {
    const { POST } = await import('@/app/api/conversations/[conversationId]/messages/route');
    const form = new FormData();
    form.append('accountId', 'openwa:s1');
    form.append('attachment', new File([new Uint8Array([1])], 'voice.ogg', { type: 'audio/ogg' }));
    form.append('voiceNote', 'true');
    const req = new Request(`https://crm.example/x`, { method: 'POST', body: form });

    const res = await POST(req, { params: Promise.resolve({ conversationId: chatId }) });
    expect(res.status).toBe(200);
    expect(calls[0].path).toBe('/api/sessions/s1/messages/send-audio');
    expect(calls[0].body).toMatchObject({ ptt: true });
  });

  it('nota de voz em MP4 é convertida para Ogg/Opus antes do envio', async () => {
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      calls.push({ path, body: JSON.parse(String(init?.body)) });
      if (path.endsWith('/media/convert/voice')) return Response.json({ base64: 'T2dn', mimetype: 'audio/ogg; codecs=opus' });
      return Response.json({ messageId: 'wa-sent-1' });
    });
    const { openwaSendMedia } = await import('@/lib/server/openwa');
    const file = new File([new Uint8Array([1])], 'voice.m4a', { type: 'audio/mp4' });

    await openwaSendMedia('s1', chatId, 'audio', file, { ptt: true });

    expect(calls.map((c) => c.path)).toEqual(['/api/sessions/s1/media/convert/voice', '/api/sessions/s1/messages/send-audio']);
    expect(calls[1].body).toMatchObject({ base64: 'T2dn', mimetype: 'audio/ogg; codecs=opus', ptt: true });
  });

  it('se a conversão falha, não envia o áudio', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      calls.push({ path: new URL(String(input)).pathname, body: undefined });
      return new Response('disabled', { status: 503 });
    });
    const { openwaSendMedia } = await import('@/lib/server/openwa');
    const file = new File([new Uint8Array([1])], 'voice.m4a', { type: 'audio/mp4' });

    const sent = await openwaSendMedia('s1', chatId, 'audio', file, { ptt: true });

    expect(sent).toMatchObject({ ok: false, status: 503 });
    expect(calls).toHaveLength(1);
  });

  it('anexo sem instância do OpenWA segue cru pra Zernio', async () => {
    const { POST } = await import('@/app/api/conversations/[conversationId]/messages/route');
    const form = new FormData();
    form.append('accountId', 'z-account-1');
    form.append('attachment', new File([new Uint8Array([1])], 'foto.png', { type: 'image/png' }));
    const req = new Request(`https://crm.example/x`, { method: 'POST', body: form });

    await POST(req, { params: Promise.resolve({ conversationId: chatId }) });
    expect(calls.some((c) => c.path.includes('/v1/inbox/'))).toBe(true);
    expect(calls.some((c) => c.path.includes('/sessions/'))).toBe(false);
  });
});

describe('link de chamada (só no canal não oficial)', () => {
  it('devolve o link gerado pelo gateway', async () => {
    const { POST } = await import('@/app/api/conversations/[conversationId]/calls/route');
    const req = new Request('https://crm.example/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accountId: 'openwa:s1', type: 'video' }),
    });
    const res = await POST(req, { params: Promise.resolve({ conversationId: chatId }) });
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown).toMatchObject({ data: { link: 'https://call.whatsapp.com/voice/abc' } });
    expect(calls[0].path).toBe('/api/sessions/s1/calls/link');
    expect(calls[0].body).toMatchObject({ type: 'video' });
  });

  it('recusa canal oficial, sem chamar o gateway', async () => {
    const { POST } = await import('@/app/api/conversations/[conversationId]/calls/route');
    const req = new Request('https://crm.example/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accountId: 'z-account-1', type: 'audio' }),
    });
    const res = await POST(req, { params: Promise.resolve({ conversationId: chatId }) });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

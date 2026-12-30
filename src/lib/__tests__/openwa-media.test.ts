import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/access', () => ({ guardConversation: async () => null }));

const asked: URL[] = [];
const chatId = '5511000000001@c.us';

beforeEach(() => {
  vi.resetModules();
  asked.length = 0;
  vi.stubEnv('OPENWA_BASE_URL', 'https://openwa.example');
  vi.stubEnv('OPENWA_API_KEY', 'test-key');
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    asked.push(url);
    if (url.pathname.endsWith('/media')) {
      return new Response('0123456789', { headers: { 'content-type': 'audio/ogg' } });
    }
    const base = { chatId, direction: 'incoming', createdAt: '2026-12-23T12:00:00Z', body: '' };
    return Response.json({
      messages: [
        { ...base, id: '1', waMessageId: 'wa1', type: 'voice' },
        { ...base, id: '2', waMessageId: 'wa2', type: 'document', metadata: { media: { filename: 'a.pdf' } } },
        { ...base, id: '3', waMessageId: 'wa3', type: 'revoked' },
        { ...base, id: '4', waMessageId: 'wa4', type: 'image', metadata: { media: { mimetype: '', omitted: true } } },
      ],
    });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const get = async (headers: Record<string, string> = {}, account = 'openwa:s1') => {
  const { GET } = await import('@/app/api/conversations/[conversationId]/messages/[messageId]/media/route');
  const req = new Request(`https://crm.example/x?accountId=${encodeURIComponent(account)}`, { headers });
  return GET(req, { params: Promise.resolve({ conversationId: chatId, messageId: 'wa1' }) });
};

describe('arquivos da API não oficial', () => {
  it('a lista aponta para o CRM, sem pedir o conteúdo embutido', async () => {
    const { openwaListMessages } = await import('@/lib/server/openwa');
    const list = await openwaListMessages('s1', chatId, { sortOrder: 'desc' });
    expect(asked[0].searchParams.get('inlineMedia')).toBe('false');
    expect(list[0].attachments?.[0]).toMatchObject({ type: 'audio' });
    expect(list[0].attachments?.[0].url).toContain('/messages/wa1/media?accountId=openwa%3As1');
    expect(list[1].attachments?.[0]).toMatchObject({ type: 'file', name: 'a.pdf' });
    expect(list[2].deliveryStatus).toBe('deleted');
    expect(list[3].attachments).toBeUndefined();
    expect(list[3].message).toBe('📎 Arquivo não disponível');
  });

  it('entrega o arquivo inteiro ou só o pedaço pedido', async () => {
    const full = await get();
    expect(full.status).toBe(200);
    expect(full.headers.get('content-type')).toBe('audio/ogg');
    expect(await full.text()).toBe('0123456789');

    const part = await get({ range: 'bytes=2-4' });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10');
    expect(await part.text()).toBe('234');
  });

  it('recusa sessão malformada sem chamar o gateway', async () => {
    expect((await get({}, 'openwa:../x')).status).toBe(404);
    expect(asked).toHaveLength(0);
  });
});

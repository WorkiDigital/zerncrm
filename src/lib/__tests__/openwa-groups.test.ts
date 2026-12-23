import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const chats = [
  { id: '1@g.us', name: 'Grupo', timestamp: 3 },
  { id: '5511000000001@c.us', name: 'Ana', timestamp: 2 },
  { id: '2@g.us', name: 'Outro grupo', isGroup: true, timestamp: 1 },
  { id: 'status@broadcast', name: 'status', timestamp: 4 },
  { id: '3@newsletter', name: 'Canal', timestamp: 4 },
];
const asked: string[] = [];

beforeEach(() => {
  vi.resetModules();
  asked.length = 0;
  vi.stubEnv('OPENWA_BASE_URL', 'https://openwa.example');
  vi.stubEnv('OPENWA_API_KEY', 'test-key');
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/chats')) {
      asked.push(url.searchParams.get('limit')!);
      return Response.json(chats);
    }
    return Response.json({ pictures: {}, messages: [] });
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('grupos por instância', () => {
  it('por padrão traz grupos e conversas, sem status nem canais', async () => {
    const { openwaListConversations } = await import('@/lib/server/openwa');
    expect(await openwaListConversations('s')).toHaveLength(3);
    expect(asked).toEqual(['200']);
  });

  it('com grupos escondidos, traz só as conversas e pede mais chats ao servidor', async () => {
    const { openwaListConversations } = await import('@/lib/server/openwa');
    const list = await openwaListConversations('s', { hideGroups: true });
    expect(list.map((c) => c.participantName)).toEqual(['Ana']);
    expect(asked).toEqual(['1000']);
  });
});

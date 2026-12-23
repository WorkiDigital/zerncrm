import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PHOTO = 'https://pps.whatsapp.net/example.jpg';
const SECOND_PHOTO = 'https://pps.whatsapp.net/new.jpg';
const ids = (count: number) => Array.from({ length: count }, (_, i) => `${550000000000 + i}@s.whatsapp.net`);

type PictureRequest = { session: string; ids: string[]; signal?: AbortSignal | null };

function mockGateway(
  chatIds: string[],
  pictures: (request: PictureRequest) => Response | Promise<Response>,
) {
  const requests: PictureRequest[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const session = url.pathname.split('/')[3];
    expect(new Headers(init?.headers).get('X-API-Key')).toBe('test-key');
    if (url.pathname.endsWith('/chats')) {
      return Response.json(chatIds.map((id) => ({ id, name: id, timestamp: 1 })));
    }
    expect(url.pathname).toBe(`/api/sessions/${session}/contacts/profile-pictures`);
    const request = { session, ids: url.searchParams.get('ids')!.split(','), signal: init?.signal };
    requests.push(request);
    return pictures(request);
  });
  vi.stubGlobal('fetch', fetchMock);
  return requests;
}

const result = (entries: Record<string, string | null>) => Response.json({ pictures: entries });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('OPENWA_BASE_URL', 'https://openwa.example');
  vi.stubEnv('OPENWA_API_KEY', 'test-key');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('OpenWA conversation profile pictures', () => {
  it('in background mode answers without waiting for slow pictures, which show up next time', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const chatIds = ids(2);
    mockGateway(chatIds, async ({ ids: batch }) => {
      await gate;
      return result(Object.fromEntries(batch.map((id) => [id, PHOTO])));
    });
    const { openwaListConversations } = await import('@/lib/server/openwa');

    const first = await openwaListConversations('one', { background: true });
    expect(first.map((c) => c.participantPicture)).toEqual([null, null]);
    release();
    const second = await openwaListConversations('one');
    expect(second.every((c) => c.participantPicture === PHOTO)).toBe(true);
  });

  it('enriches contacts and groups in batches of 50 and reuses cached pictures', async () => {
    const chatIds = [...ids(50), '123@g.us', '456@lid'];
    const requests = mockGateway(chatIds, ({ ids: batch }) =>
      result(Object.fromEntries(batch.map((id) => [id, PHOTO]))),
    );
    const { openwaListConversations } = await import('@/lib/server/openwa');

    const first = await openwaListConversations('one');
    expect(first).toHaveLength(52);
    expect(first.every((c) => c.participantPicture === PHOTO)).toBe(true);
    expect(requests.map((r) => r.ids.length)).toEqual([50, 2]);
    expect(requests[0].signal).toBeInstanceOf(AbortSignal);
    expect(await openwaListConversations('one')).toEqual(first);
    expect(requests).toHaveLength(2);
  });

  it('automatically fetches a new conversation on the next poll', async () => {
    const chatIds = ids(1);
    const requests = mockGateway(chatIds, ({ ids: batch }) =>
      result(Object.fromEntries(batch.map((id) => [id, PHOTO]))),
    );
    const { openwaListConversations } = await import('@/lib/server/openwa');

    await openwaListConversations('one');
    chatIds.unshift('new@lid');
    const conversations = await openwaListConversations('one');
    expect(conversations[0].participantPicture).toBe(PHOTO);
    expect(requests[1].ids).toEqual(['new@lid']);
  });

  it('refreshes missing photos sooner than present photos and picks up changes', async () => {
    const [first, second] = ids(2);
    let now = 100_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const requests = mockGateway([first, second], ({ ids: batch }) =>
      result(Object.fromEntries(batch.map((id) => [id, now === 100_000 ? (id === first ? PHOTO : null) : SECOND_PHOTO]))),
    );
    const { openwaListConversations } = await import('@/lib/server/openwa');

    expect((await openwaListConversations('one')).map((c) => c.participantPicture)).toEqual([PHOTO, null]);
    now += 20_000;
    await openwaListConversations('one');
    expect(requests).toHaveLength(1);
    now += 40_000;
    expect((await openwaListConversations('one')).map((c) => c.participantPicture)).toEqual([PHOTO, SECOND_PHOTO]);
    expect(requests[1].ids).toEqual([second]);
    now += 15 * 60_000;
    expect((await openwaListConversations('one')).map((c) => c.participantPicture)).toEqual([SECOND_PHOTO, SECOND_PHOTO]);
    expect(requests[2].ids).toEqual([first, second]);
  });

  it('does not cache ids omitted by a partial batch', async () => {
    const [first, second] = ids(2);
    const requests = mockGateway([first, second], ({ ids: batch }) =>
      batch.includes(first) ? result({ [first]: null }) : result({ [second]: PHOTO }),
    );
    const { openwaListConversations } = await import('@/lib/server/openwa');

    expect((await openwaListConversations('one')).map((c) => c.participantPicture)).toEqual([null, null]);
    expect((await openwaListConversations('one')).map((c) => c.participantPicture)).toEqual([null, PHOTO]);
    expect(requests.map((r) => r.ids)).toEqual([[first, second], [second]]);
  });

  it('keeps photos separate across sessions and deduplicates concurrent refreshes', async () => {
    const [id] = ids(1);
    const requests = mockGateway([id], ({ session }) => result({ [id]: session === 'one' ? PHOTO : SECOND_PHOTO }));
    const { openwaListConversations } = await import('@/lib/server/openwa');

    const [first, same, other] = await Promise.all([
      openwaListConversations('one'),
      openwaListConversations('one'),
      openwaListConversations('two'),
    ]);
    expect(first[0].participantPicture).toBe(PHOTO);
    expect(same[0].participantPicture).toBe(PHOTO);
    expect(other[0].participantPicture).toBe(SECOND_PHOTO);
    expect(requests.filter((r) => r.session === 'one')).toHaveLength(1);
    expect(requests.filter((r) => r.session === 'two')).toHaveLength(1);
  });

  it.each(['http', 'network', 'invalid'] as const)('keeps the inbox usable after a %s error and retries', async (failure) => {
    const [id] = ids(1);
    let broken = true;
    const requests = mockGateway([id], () => {
      if (!broken) return result({ [id]: PHOTO });
      if (failure === 'http') return new Response(null, { status: 409 });
      if (failure === 'network') throw new Error('unavailable');
      return new Response('invalid json');
    });
    const { openwaListConversations } = await import('@/lib/server/openwa');

    const [conversation] = await openwaListConversations('one');
    expect(conversation.id).toBe(id);
    expect(conversation.participantPicture).toBeNull();
    broken = false;
    expect((await openwaListConversations('one'))[0].participantPicture).toBe(PHOTO);
    expect(requests).toHaveLength(2);
  });
});

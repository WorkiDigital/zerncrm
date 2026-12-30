import { beforeEach, describe, expect, it, vi } from 'vitest';

const zernioFetch = vi.fn();
let selected: string[] = [];
let hiddenGroups = new Set<string>();
const listCalls: { id: string; hideGroups?: boolean }[] = [];

vi.mock('@/lib/server/openwa-prefs', () => ({ hiddenGroupSessions: async () => hiddenGroups }));

vi.mock('@/lib/server/zernio', () => ({
  hasApiKey: () => true,
  zernioFetch,
  forwardQuery: () => 'limit=100',
  missingKeyResponse: vi.fn(),
  passthrough: (r: Response) => r,
  proxy: vi.fn(),
  jsonWithUpstreamHeaders: (body: unknown) => Response.json(body),
}));
vi.mock('@/lib/server/access', () => ({
  getAccess: async () => ({ member: { role: 'admin' } }),
  visibleConversationIds: async () => null,
  guardSend: vi.fn(),
}));
vi.mock('@/lib/crm-access', () => ({ canSeeChannel: () => true, seesAllChannels: () => true }));
vi.mock('@/lib/server/form-leads', () => ({ readBlocklist: async () => new Map() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));
vi.mock('@/lib/server/settings', () => ({
  fetchMessageAccounts: async () => ({ accounts: [], profiles: [] }),
  readSettings: () => ({ selectedAccountIds: selected }),
  onlyOpenwaStored: () => selected.every((id) => id.startsWith('openwa:')),
}));
vi.mock('@/lib/server/openwa', () => ({
  openwaConfigured: () => true,
  openwaSessionIdOf: (id: string) => (id.startsWith('openwa:') ? id.slice(7) : null),
  openwaListConversations: async (id: string, opts?: { hideGroups?: boolean }) => {
    listCalls.push({ id, hideGroups: opts?.hideGroups });
    return [{ id: `chat-${id}`, platform: 'whatsapp' }];
  },
}));

const get = async () => {
  const { GET } = await import('@/app/api/conversations/route');
  return (await GET(new Request('https://crm.example/api/conversations'))).json();
};

beforeEach(() => {
  hiddenGroups = new Set();
  listCalls.length = 0;
  zernioFetch.mockReset();
  zernioFetch.mockImplementation(async () =>
    Response.json({ data: [{ id: 'z1', accountId: 'zer', platform: 'whatsapp' }] }),
  );
});

describe('lista de conversas', () => {
  it('só com OpenWA marcado, não consulta a Zernio', async () => {
    selected = ['openwa:one'];
    const body = await get();
    expect(body.data.map((c: { id: string }) => c.id)).toEqual(['chat-one']);
    expect(zernioFetch).not.toHaveBeenCalled();
  });

  it('com as duas marcadas, junta as conversas', async () => {
    selected = ['zer', 'openwa:one'];
    const body = await get();
    expect(body.data.map((c: { id: string }) => c.id)).toEqual(['z1', 'chat-one']);
    expect(zernioFetch).toHaveBeenCalledTimes(1);
  });

  it('respeita a escolha de grupos de cada instância', async () => {
    selected = ['openwa:one', 'openwa:two'];
    hiddenGroups = new Set(['two']);
    await get();
    expect(listCalls).toEqual([{ id: 'one', hideGroups: false }, { id: 'two', hideGroups: true }]);
  });
});

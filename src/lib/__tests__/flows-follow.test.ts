import { beforeEach, describe, expect, it, vi } from 'vitest';

const zernioFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/zernio', () => ({ zernioFetch }));

import { simSay, startSim, type SimState } from '@/lib/flows/simulate';
import type { FlowGraph, FlowNode, FlowNodeData, FlowPerson, NodeType } from '@/lib/flows/types';
import { validateFlow } from '@/lib/flows/validate';
import { handleInbound } from '@/lib/server/flows';

/** Pedir para seguir antes do link: confere, pede, confere de novo e, na segunda vez, manda o link do mesmo jeito. */
const F = '00000000-0000-4000-8000-000000000001';
const n = (id: string, type: NodeType, data: FlowNodeData = {}): FlowNode => ({ id, type, data, position: { x: 0, y: 0 } });
const follows = { conditions: [{ field: 'follows', op: 'equals' as const, value: '' }] };
const ask = (text: string): FlowNodeData => ({
  messages: [{ text }],
  options: [{ id: 'perfil', title: 'Abrir perfil', url: 'https://instagram.com/conta' }, { id: 'ja', title: 'Já segui' }],
});
const edges = ['t>oi', 'oi>c1>opt:quero', 'oi>c1', 'c1>link>true', 'c1>p1>false', 'p1>c2>opt:ja', 'p1>c2', 'c2>link>true', 'c2>p2>false', 'p2>link>opt:ja', 'p2>link'];
const flow: FlowGraph = {
  id: F, name: 'Link para quem segue', version: 1,
  nodes: [
    n('t', 'trigger', { trigger: 'comment', accountId: 'IG', keywords: [{ value: 'link', match: 'contains' }] }),
    n('oi', 'message', { messages: [{ text: 'Quer receber o link?' }], options: [{ id: 'quero', title: 'Quero o link' }] }),
    n('c1', 'condition', follows),
    n('p1', 'message', ask('O link é para quem segue o perfil.')),
    n('c2', 'condition', follows),
    n('p2', 'message', ask('Ainda não apareceu aqui.')),
    n('link', 'message', { messages: [{ text: 'Aqui está!' }], options: [{ id: 'abrir', title: 'Abrir', url: 'https://exemplo.com' }] }),
  ],
  edges: edges.map((id) => {
    const [source, target, sourceHandle] = id.split('>');
    return { id, source, target, sourceHandle: sourceHandle ?? null };
  }),
};

const names = { stage: () => undefined, flow: () => undefined };
const robot = (s: SimState) => s.lines.flatMap((l) => (l.from === 'robot' ? [l.message.text] : []));

describe('botão Testar', () => {
  const begin = async () => simSay(flow, startSim('instagram', 'IG'), { text: 'link', kind: 'comment' }, names);
  const say = (s: SimState, text: string) => simSay(flow, s, { text }, names);

  it('quem já segue recebe o link sem pedido', async () => {
    const s = await say({ ...(await begin()), follows: true }, 'Quero o link');
    expect(robot(s)).toEqual(['Quer receber o link?', 'Aqui está!']);
  });
  it('quem não segue recebe o pedido, segue, toca e recebe o link', async () => {
    const asked = await say(await begin(), 'Quero o link');
    expect(robot(asked).at(-1)).toBe('O link é para quem segue o perfil.');
    expect(robot(await say({ ...asked, follows: true }, 'Já segui')).at(-1)).toBe('Aqui está!');
  });
  it('ninguém fica preso: na segunda vez o link sai do mesmo jeito', async () => {
    const twice = await say(await say(await begin(), 'Quero o link'), 'Já segui');
    expect(robot(twice).at(-1)).toBe('Ainda não apareceu aqui.');
    expect(robot(await say(twice, 'Já segui')).at(-1)).toBe('Aqui está!');
  });
});

describe('no servidor', () => {
  const person: FlowPerson = {
    id: 'P', accountId: 'IG', conversationId: 'u1', platform: 'instagram', username: 'pessoa', name: 'Pessoa', phone: null,
    fields: {}, tagIds: [], lastInboundAt: new Date().toISOString(), optedOut: false, paused: false,
  };
  const tap = async () => {
    const rpc = vi.fn(async (name: string) => ({
      data: name === 'flow_begin' ? { status: 'ok', person, first: false, flows: [flow], session: { id: 'S1', nodeId: 'oi', waiting: 'reply', vars: {}, flow } } : null,
      error: null,
    }));
    await handleInbound({ rpc } as never, 'tk', {
      eventId: 'e', kind: 'message', accountId: 'IG', conversationId: 'u1', platform: 'instagram', username: null, name: null, phone: null,
      text: 'Quero o link', payload: `zf:${F}:oi:quero`, at: new Date().toISOString(),
    });
    return zernioFetch.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init.body).message);
  };
  const zernio = (follow: () => Response) => zernioFetch.mockImplementation(async (path: string) => (path.includes('/follow-status/') ? follow() : Response.json({})));
  beforeEach(() => {
    zernioFetch.mockReset();
  });

  it('pergunta à Zernio na hora e manda o que combina com a resposta', async () => {
    zernio(() => Response.json({ isFollower: false }));
    expect(await tap()).toEqual(['O link é para quem segue o perfil.']);
    expect(zernioFetch.mock.calls[0][0]).toBe('/v1/accounts/IG/follow-status/u1?refresh=true');
    zernioFetch.mockReset();
    zernio(() => Response.json({ isFollower: true }));
    expect(await tap()).toEqual(['Aqui está!']);
  });
  it('sem resposta da Meta ou com erro da Zernio, o link sai', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const answer of [() => Response.json({ isFollower: null, unavailableReason: 'consent_required' }), () => new Response('', { status: 503 }), () => { throw new Error('rede'); }]) {
      zernioFetch.mockReset();
      zernio(answer);
      expect(await tap()).toEqual(['Aqui está!']);
    }
  });
});

describe('conferência antes de publicar', () => {
  const known = { stageIds: new Set<string>(), tagIds: new Set<string>(), liveFlows: [], accounts: [{ id: 'IG', platform: 'instagram' }, { id: 'WA', platform: 'whatsapp' }] };
  it('o fluxo completo passa sem erro nem aviso', () => expect(validateFlow(flow.nodes, flow.edges, known)).toEqual([]));
  it('logo depois do comentário avisa; no WhatsApp é erro', () => {
    const at = (trigger: FlowNodeData) => validateFlow([n('t', 'trigger', { keywords: [{ value: 'link', match: 'exact' }], ...trigger }), n('c', 'condition', follows)], [{ id: 'a', source: 't', target: 'c' }], known);
    expect(at({ trigger: 'comment', accountId: 'IG' })).toEqual([expect.objectContaining({ level: 'warning', message: expect.stringContaining('quem só comentou') })]);
    expect(at({ trigger: 'keyword', accountId: 'WA' })).toEqual([expect.objectContaining({ level: 'error', message: expect.stringContaining('só existe no Instagram') })]);
    expect(at({ trigger: 'keyword', accountId: 'IG' })).toEqual([]);
  });
});

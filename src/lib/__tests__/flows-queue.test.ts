import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const zernioFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/zernio', () => ({ zernioFetch }));

import { FlowBusy, isQueued, resumeFrom, runFlow, type FlowDeps } from '@/lib/flows/run';
import type { FlowGraph, FlowNode, FlowNodeData, FlowPerson, NodeType } from '@/lib/flows/types';
import { drainDue, handleInbound } from '@/lib/server/flows';

/** A Zernio recusa por excesso: a mensagem espera a vez em vez de se perder. */
const F = '00000000-0000-4000-8000-000000000001';
const n = (id: string, type: NodeType, data: FlowNodeData = {}): FlowNode => ({ id, type, data, position: { x: 0, y: 0 } });
const msg = (...texts: string[]) => ({ messages: texts.map((text) => ({ text })) });
const flow = (nodes: FlowNode[]): FlowGraph => ({
  id: F, name: 'Live', version: 1, nodes: [n('t', 'trigger', { trigger: 'keyword', keywords: [{ value: 'live', match: 'contains' }] }), ...nodes],
  edges: nodes.map((x, i) => ({ id: x.id, source: i ? nodes[i - 1].id : 't', target: x.id })),
});
const person = (over: Partial<FlowPerson> = {}): FlowPerson => ({
  id: 'P', accountId: 'IG', conversationId: 'u1', platform: 'instagram', username: 'ana', name: 'Ana', phone: null,
  fields: { telefone: '11900000000' }, tagIds: [], lastInboundAt: new Date().toISOString(), optedOut: false, paused: false, ...over,
});
const busy = () => new Response('', { status: 429, headers: { 'retry-after': '7' } });

// Depois de uma recusa o servidor fica segundos sem chamar a Zernio: cada teste começa um minuto adiante.
let clock = Date.now();
beforeEach(() => {
  vi.useFakeTimers({ now: (clock += 60_000), toFake: ['Date'] });
  zernioFetch.mockReset();
  zernioFetch.mockImplementation(async () => Response.json({}));
});
afterEach(() => void vi.useRealTimers());

describe('no motor', () => {
  const NOW = Date.now();
  const go = (f: FlowGraph, over: Partial<FlowDeps>, vars: Record<string, string> = {}, start = f.nodes[1], p = person()) =>
    runFlow({ flow: f, person: p, vars, start, deps: { now: () => NOW, random: () => 0, sleep: async () => {}, send: async () => {}, ...over } as FlowDeps });

  it('para no bloco que não saiu e continua da mesma parte, sem repetir a que já foi', async () => {
    const f = flow([n('a', 'message', msg('Um', 'Dois')), n('b', 'message', msg('Três'))]);
    const said: string[] = [];
    let full = true;
    const send = async (m: { text?: string }) => {
      if (m.text === 'Dois' && full) throw new FlowBusy(7000);
      said.push(m.text!);
    };
    const first = await go(f, { send });
    expect(said).toEqual(['Um']);
    expect(first.wait).toEqual({ nodeId: 'a', waiting: 'time', wakeAt: new Date(NOW + 7000).toISOString() });
    expect(isQueued(first)).toBe(true);
    expect(first.events.map((e) => e.kind)).toEqual(['node', 'sent']);

    full = false;
    const back = resumeFrom(f, { ...first.wait!, vars: first.vars }, null)!;
    const second = await go(f, { send }, first.vars, back.start!);
    expect(said).toEqual(['Um', 'Dois', 'Três']);
    expect(second.events.map((e) => [e.kind, e.nodeId])).toEqual([['sent', 'a'], ['node', 'b'], ['sent', 'b'], ['finished', undefined]]);
    expect(second.vars).toEqual({});
  });
  it('a única resposta a quem só comentou não é gasta quando não saiu', async () => {
    const f = flow([n('a', 'message', msg('Oi'))]);
    const vars = { comentario_id: 'c', post_id: 'p' };
    const p = person({ lastInboundAt: null });
    const first = await go(f, { privateReply: async () => { throw new FlowBusy(1000); } }, vars, f.nodes[1], p);
    expect(first.vars).not.toHaveProperty('direct_enviado');
    const reply = vi.fn(async () => {});
    await go(f, { privateReply: reply }, first.vars, f.nodes[1], p);
    expect(reply).toHaveBeenCalledTimes(1);
  });
  it('“Segue a conta” também espera: excesso não vira “segue”', async () => {
    const f = flow([n('c', 'condition', { conditions: [{ field: 'follows', op: 'equals', value: '' }] })]);
    expect((await go(f, { follows: async () => { throw new FlowBusy(1000); } })).wait).toMatchObject({ nodeId: 'c', waiting: 'time' });
  });
  it('depois de 12 horas desiste, registra a falha e o fluxo segue', async () => {
    const f = flow([n('a', 'message', msg('Um')), n('b', 'handoff')]);
    const r = await go(f, { send: async () => { throw new FlowBusy(1000); } }, { fila_em: 'a:0', fila_desde: new Date(NOW - 13 * 3_600_000).toISOString() });
    expect(r.events.map((e) => e.kind)).toEqual(['failed', 'node', 'handoff']);
    expect(r.vars).toEqual({});
  });
  it('outro começo enquanto espera ignora a marca da fila; espera comum segue para o próximo bloco', async () => {
    const f = flow([n('a', 'message', msg('Um', 'Dois')), n('d', 'delay', { amount: 1, unit: 'hours' }), n('b', 'message', msg('Três'))]);
    const said: string[] = [];
    await go(f, { send: async (m) => void said.push(m.text!) }, { fila_em: 'x:1', fila_desde: 'z' });
    expect(said).toEqual(['Um', 'Dois']);
    expect(resumeFrom(f, { nodeId: 'd', waiting: 'time', vars: { fila_em: 'a:0' } }, null)?.start?.id).toBe('b');
  });
});

describe('no servidor', () => {
  /** Banco de mentira com uma pessoa: guarda onde ela parou e devolve quando a hora chega. */
  function db(f: FlowGraph, p = person()) {
    let waiting: { nodeId: string; waiting: string; vars: Record<string, string>; wakeAt: string } | null = null;
    const log: string[] = [];
    const results: { events: { kind: string }[] }[] = [];
    const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      log.push(name);
      if (name === 'flow_begin') return { data: { status: 'ok', person: p, first: false, flows: [f], session: null }, error: null };
      if (name === 'flow_may_message') return { data: 'ok', error: null };
      if (name === 'flow_commit') {
        const r = args.p_result as { session: { status: string } & NonNullable<typeof waiting>; events: { kind: string }[] };
        results.push(r);
        waiting = r.session.status === 'waiting' ? r.session : null;
        return { data: null, error: null };
      }
      if (name === 'flow_due') {
        if (!waiting || Date.parse(waiting.wakeAt) > Date.now()) return { data: [], error: null };
        const s = waiting;
        waiting = null;
        return { data: [{ person: p, flows: [f], session: { id: 'S', nodeId: s.nodeId, waiting: s.waiting, vars: s.vars, flow: f } }], error: null };
      }
      return { data: null, error: null };
    });
    return { client: { rpc } as never, log, results };
  }
  const event = { eventId: 'e', kind: 'message' as const, accountId: 'IG', conversationId: 'u1', platform: 'instagram' as const, username: null, name: null, phone: null, text: 'live', payload: null, at: new Date().toISOString() };

  it('recusada por excesso, a mensagem sai no relógio, uma vez só', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: clock });
    const d = db(flow([n('a', 'message', msg('Aqui está!'))]));
    zernioFetch.mockImplementationOnce(async () => busy()).mockImplementationOnce(async () => busy());
    expect(await handleInbound(d.client, 'tk', event)).toBe('queued');
    await vi.advanceTimersByTimeAsync(7_000);
    const tick = drainDue(d.client, 'tk', 45_000);
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await tick).toBe(2);
    expect(zernioFetch).toHaveBeenCalledTimes(3);
    expect(d.results.at(-1)!.events.map((e) => e.kind)).toEqual(['sent', 'finished']);
  });
  it('o limite por hora da Meta, com outro código, também vai para a fila; outra recusa é falha', async () => {
    const d = db(flow([n('a', 'message', msg('Oi'))]));
    zernioFetch.mockImplementationOnce(async () => Response.json({ error: 'Meta (#613) Calls to this api have exceeded the rate limit.' }, { status: 400 }));
    expect(await handleInbound(d.client, 'tk', event)).toBe('queued');
    zernioFetch.mockImplementationOnce(async () => Response.json({ error: 'Conversa encerrada' }, { status: 400 }));
    expect(await handleInbound(d.client, 'tk', event)).toBe('started');
    expect(d.results.at(-1)!.events.map((e) => e.kind)).toContain('failed');
  });
  it('modelo que não saiu devolve a vaga do limite', async () => {
    const template = { accountId: 'WA', name: 'm', language: 'pt_BR', body: 'Oi', params: [] };
    const d = db(flow([n('a', 'message', { via: 'template', template, phoneField: 'telefone' })]));
    zernioFetch.mockImplementationOnce(async () => busy());
    expect(await handleInbound(d.client, 'tk', event)).toBe('queued');
    expect(d.log).toEqual(['flow_begin', 'flow_may_message', 'flow_template_undo', 'flow_commit']);
  });
  it('com a Zernio cheia, a próxima pessoa vai para a fila sem gastar outra chamada', async () => {
    const f = flow([n('a', 'message', msg('Oi'))]);
    zernioFetch.mockImplementationOnce(async () => busy());
    expect(await handleInbound(db(f).client, 'tk', event)).toBe('queued');
    expect(await handleInbound(db(f).client, 'tk', event)).toBe('queued');
    expect(zernioFetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(clock + 6_000);
    expect(await handleInbound(db(f).client, 'tk', event)).toBe('started');
  });
  it('sem ninguém esperando, o relógio termina na primeira consulta', async () => {
    const d = db(flow([]));
    expect(await drainDue(d.client, 'tk', 45_000)).toBe(0);
    expect(d.log).toEqual(['flow_due']);
  });
});

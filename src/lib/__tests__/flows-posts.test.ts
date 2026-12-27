import { describe, expect, it, vi } from 'vitest';
import { inboundFromWebhook } from '@/lib/flows/inbound';
import { findEntry } from '@/lib/flows/match';
import { runFlow, type FlowDeps } from '@/lib/flows/run';
import { simSay, startSim } from '@/lib/flows/simulate';
import type { FlowEdge, FlowGraph, FlowNode, FlowNodeData, NodeType } from '@/lib/flows/types';
import { validateFlow } from '@/lib/flows/validate';

const n = (id: string, type: NodeType, data: FlowNodeData = {}): FlowNode => ({ id, type, data, position: { x: 0, y: 0 } });
const edge = (source: string, target: string): FlowEdge => ({ id: `${source}-${target}`, source, target });
const live = { trigger: 'comment' as const, accountId: 'IG', keywords: [{ value: 'live', match: 'contains' as const }] };
const flow = (id: string, posts?: string[], more: FlowNode[] = [n('m', 'message', { messages: [{ text: 'Oi' }] })]): FlowGraph => ({
  id, name: id, version: 1, nodes: [n('t', 'trigger', { ...live, ...(posts ? { posts: posts.map((p) => ({ id: p })) } : {}) }), ...more], edges: [edge('t', more[0].id)],
});
/** Aviso no formato real: comentário em anúncio traz o código do anúncio e o do post original. */
const comment = (over: object = {}) =>
  inboundFromWebhook({ id: 'e', event: 'comment.received', account: { id: 'IG', username: 'conta' }, comment: { id: 'c', platform: 'instagram', platformPostId: '111', text: 'LIVE', author: { id: 'u', username: 'ana' }, ...over } })!;

describe('em quais posts', () => {
  it('sem post marcado vale para todos; com post marcado, só para ele', () => {
    expect(findEntry([flow('todos')], comment(), false)?.flow.id).toBe('todos');
    expect(findEntry([flow('um', ['111'])], comment(), false)?.flow.id).toBe('um');
    expect(findEntry([flow('outro', ['222'])], comment(), false)).toBeNull();
    expect(findEntry([flow('nenhum', [])], comment(), false)).toBeNull();
  });
  it('comentário no anúncio do post marcado também vale', () => {
    const onAd = comment({ platformPostId: '999', ad: { id: 'AD', originalMediaId: '111' } });
    expect(onAd).toMatchObject({ postId: '999', postIds: ['999', '111'] });
    expect(findEntry([flow('um', ['111'])], onAd, false)?.flow.id).toBe('um');
  });
  it('o fluxo do post ganha do que vale para todos, em qualquer ordem', () => {
    for (const list of [[flow('todos'), flow('um', ['111'])], [flow('um', ['111']), flow('todos')]]) {
      expect(findEntry(list, comment(), false)?.flow.id).toBe('um');
      expect(findEntry(list, comment({ platformPostId: '222' }), false)?.flow.id).toBe('todos');
    }
  });
  it('o botão Testar comenta em um dos posts marcados', async () => {
    const s = await simSay(flow('um', ['111']), startSim('instagram', 'IG'), { text: 'live', kind: 'comment' }, { stage: () => undefined, flow: () => undefined });
    expect(s.lines).toContainEqual({ from: 'robot', message: { text: 'Oi' } });
  });
});

describe('até três respostas no comentário', () => {
  const reply = async (data: FlowNodeData, random: number) => {
    const commentReply = vi.fn(async () => {});
    const f = flow('f', undefined, [n('r', 'commentReply', data)]);
    await runFlow({
      flow: f, start: f.nodes[1], vars: { comentario_id: 'c', post_id: '111' },
      person: { id: 'p', accountId: 'IG', conversationId: 'u', platform: 'instagram', username: null, name: null, phone: null, fields: {}, tagIds: [], lastInboundAt: null, optedOut: false, paused: false },
      deps: { commentReply, random: () => random, now: () => 0, sleep: async () => {} } as unknown as FlowDeps,
    });
    return (commentReply.mock.calls as unknown[][])[0]?.[1];
  };
  it('sorteia entre as preenchidas; com uma só, é sempre ela', async () => {
    const three = { text: 'Um', moreTexts: ['Dois', ' ', 'Três'] };
    expect([await reply(three, 0), await reply(three, 0.4), await reply(three, 0.999)]).toEqual(['Um', 'Dois', 'Três']);
    expect(await reply({ text: 'Só esta' }, 0.999)).toBe('Só esta');
    expect(await reply({ text: '', moreTexts: ['Segunda'] }, 0)).toBe('Segunda');
    expect(await reply({ text: '' }, 0)).toBeUndefined();
  });
});

describe('conferência antes de publicar', () => {
  const check = (f: FlowGraph, liveFlows: FlowGraph[] = []) =>
    validateFlow(f.nodes, f.edges, { stageIds: new Set(), tagIds: new Set(), liveFlows, accounts: [{ id: 'IG', platform: 'instagram' }] }, f.id).map((i) => i.message);
  it('escolheu marcar e não marcou nenhum: não publica', () => expect(check(flow('f', []))).toEqual([expect.stringContaining('Marque pelo menos um post')]));
  it('mesma palavra só avisa quando os dois disputam o mesmo post', () => {
    const same = expect.stringContaining('já começa o fluxo');
    expect(check(flow('f'), [flow('g')])).toEqual([same]);
    expect(check(flow('f', ['1', '2']), [flow('g', ['2'])])).toEqual([same]);
    expect(check(flow('f', ['1']), [flow('g', ['2'])])).toEqual([]);
    expect(check(flow('f', ['1']), [flow('g')])).toEqual([]);
  });
  it('mais de três respostas não passam', () => {
    const f = (moreTexts: string[]) => flow('f', undefined, [n('r', 'commentReply', { text: 'a', moreTexts })]);
    expect(check(f(['b', 'c']))).toEqual([]);
    expect(check(f(['b', 'c', 'd']))).toEqual([expect.stringContaining('até 3 respostas')]);
  });
});

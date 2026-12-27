import { describe, expect, it } from 'vitest';
import { phraseForList, replyEvent } from '@/lib/flows/run';
import { biggestDrop, funnelOf, mainSteps, stepsOf, waitLabel, type FlowResults } from '@/lib/flows/results';
import type { FlowEdge, FlowGraph, FlowNode } from '@/lib/flows/types';

const node = (id: string, type: FlowNode['type'], data: FlowNode['data'] = {}): FlowNode => ({ id, type, position: { x: 0, y: 0 }, data });
const link = (source: string, target: string, sourceHandle: string | null = null): FlowEdge => ({ id: `${source}-${target}-${sourceHandle}`, source, target, sourceHandle });

const nodes = [
  node('t', 'trigger'),
  node('card', 'lead', { label: 'Novo lead' }),
  node('q', 'question', { options: [{ id: 'a', title: 'Quero agendar' }, { id: 'b', title: 'Agora não' }] }),
  node('area', 'setField', { field: 'area', fieldLabel: 'Quer melhorar' }),
  node('dia', 'setField', { field: 'dia', fieldLabel: 'Dia preferido' }),
  node('move', 'lead', { label: 'Move para Follow-up', moveExisting: true }),
  node('outra', 'setField', { field: 'outra', fieldLabel: 'Próxima edição' }),
];
const edges = [link('t', 'card'), link('card', 'q'), link('q', 'area', 'opt:a'), link('q', 'outra', 'opt:b'), link('area', 'dia'), link('dia', 'move'), link('dia', 'q')];
const flow: FlowGraph = { id: 'F', name: 'F', version: 1, nodes, edges };
const base: FlowResults = {
  nodes, edges, steps: null, entered: 100, entered_before: null, replied: 80, reply_since: null, won: 5, won_value: 0, won_without_value: 0, not_sent: 0,
  people: { area: 40, dia: 38, move: 20 }, timeouts: {}, choices: [], unknown: [], ads: [],
  team: { handoffs: 0, answered: 0, median_minutes: null, waiting: 0, waiting_list: [] },
};

describe('etapas do funil', () => {
  it('sozinhas, seguem o caminho principal e deixam o ramo lateral e o card de entrada de fora', () => {
    expect(mainSteps(nodes, edges)).toEqual(['area', 'dia', 'move']);
    expect(mainSteps([], [])).toEqual([]);
  });
  it('as escolhidas ganham; bloco apagado some e, sem nenhum, voltam as automáticas', () => {
    expect(stepsOf({ nodes, edges, steps: ['move', 'sumiu'] })).toEqual(['move']);
    expect(stepsOf({ nodes, edges, steps: ['sumiu'] })).toEqual(['area', 'dia', 'move']);
  });
  it('monta as linhas e acha a maior perda', () => {
    const rows = funnelOf(base);
    expect(rows.map((r) => [r.label, r.people, r.share])).toEqual([
      ['Entraram', 100, 100], ['Responderam', 80, 80], ['Respondeu: Quer melhorar', 40, 40], ['Respondeu: Dia preferido', 38, 38], ['Move para Follow-up', 20, 20], ['Fecharam', 5, 5],
    ]);
    expect(biggestDrop(rows)).toMatchObject({ from: { key: 'replied' }, to: { key: 'area' }, lost: 40 });
    expect(funnelOf({ ...base, entered: 0 })[1].share).toBe(0);
  });
  it('escreve a espera', () => {
    expect([0.2, 42, 190, 120, 4320].map(waitLabel)).toEqual(['menos de 1 min', '42 min', '3 h 10 min', '2 h', '3 dias']);
  });
});

describe('o que registrar de cada resposta', () => {
  const lost = { handoff: true, understood: false };
  it('opção escolhida, tocando ou escrevendo', () => {
    expect(replyEvent(flow, 'q', 'quero agendar', lost)).toEqual({ flowId: 'F', nodeId: 'q', kind: 'choice', detail: 'Quero agendar' });
  });
  it('não entendeu: passou para a equipe sem aproveitar a frase, ou ficou mudo', () => {
    expect(replyEvent(flow, 'q', 'tem outra data?', lost)).toMatchObject({ kind: 'unknown', detail: 'tem outra data?' });
    expect(replyEvent(flow, 'q', 'tem outra data?', null)).toMatchObject({ kind: 'unknown' });
  });
  it('entendeu a frase, ou a pergunta era aberta: só conta como resposta, sem guardar o texto', () => {
    expect(replyEvent(flow, 'q', 'estou grávida', { handoff: true, understood: true })).toEqual({ flowId: 'F', nodeId: 'q', kind: 'reply' });
    expect(replyEvent({ ...flow, nodes: [node('q', 'question')] }, 'q', 'Maria da Silva', lost)).toEqual({ flowId: 'F', nodeId: 'q', kind: 'reply' });
  });
  it('a frase guardada sai sem telefone, documento nem e-mail', () => {
    expect(phraseForList('me liga (31) 99999-0000\n ou maria@x.com, cpf 123.456.789-00')).toBe('me liga ([número] ou [e-mail] cpf [número]');
    expect(phraseForList('dia 16 às 9h')).toBe('dia 16 às 9h');
    expect(phraseForList('a'.repeat(300))).toHaveLength(120);
  });
});

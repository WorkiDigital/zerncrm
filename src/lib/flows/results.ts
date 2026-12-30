import { blockTitle } from './blocks';
import type { FlowEdge, FlowNode } from './types';

/** Contas do painel de Resultados dos fluxos. Sem banco nem tela. */

export interface FlowResults {
  nodes: FlowNode[];
  edges: FlowEdge[];
  /** Etapas escolhidas à mão. Nulo: a tela escolhe sozinha. */
  steps: string[] | null;
  entered: number;
  entered_before: number | null;
  replied: number;
  /** Desde quando as respostas são contadas; antes disso não havia registro. */
  reply_since: string | null;
  won: number;
  won_value: number;
  won_without_value: number;
  not_sent: number;
  people: Record<string, number>;
  timeouts: Record<string, number>;
  choices: { node: string; title: string; people: number }[];
  unknown: { text: string; node: string | null; times: number }[];
  ads: { name: string | null; entered: number; goal: number; won: number; value: number }[];
  team: {
    handoffs: number;
    answered: number;
    median_minutes: number | null;
    waiting: number;
    waiting_list: { name: string | null; account_id: string; conversation_id: string; since: string }[];
  };
}

export const MAX_STEPS = 8;
/** Com menos gente que isto, uma pessoa a mais ou a menos muda tudo. */
export const FEW_PEOPLE = 30;

/** Bloco que marca avanço de verdade: resposta guardada ou card que muda de etapa. */
const isMark = (n: FlowNode) => n.type === 'setField' || (n.type === 'lead' && !!n.data.moveExisting);

/**
 * Etapas quando ninguém escolheu: o caminho, a partir do começo, que passa por mais marcos.
 * Ramos laterais (“próxima edição”, por exemplo) ficam de fora. Ligação que volta para trás não conta.
 */
export function mainSteps(nodes: FlowNode[], edges: FlowEdge[]): string[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const best = new Map<string, string[]>();
  const open = new Set<string>();
  const walk = (id: string): string[] => {
    const known = best.get(id);
    if (known) return known;
    open.add(id);
    let longest: string[] = [];
    for (const e of edges) {
      if (e.source !== id || !byId.has(e.target) || open.has(e.target)) continue;
      const path = walk(e.target);
      if (path.length > longest.length) longest = path;
    }
    open.delete(id);
    const path = isMark(byId.get(id)!) ? [id, ...longest] : longest;
    best.set(id, path);
    return path;
  };
  let path: string[] = [];
  for (const n of nodes) {
    if (n.type !== 'trigger') continue;
    const p = walk(n.id);
    if (p.length > path.length) path = p;
  }
  // Um mesmo caminho nunca repete bloco, mas o resultado guardado de um trecho pode trazer um que já passou.
  return [...new Set(path)].slice(-MAX_STEPS);
}

/** As etapas em uso: as escolhidas que ainda existem no fluxo ou, sem nenhuma, as automáticas. */
export function stepsOf(r: Pick<FlowResults, 'nodes' | 'edges' | 'steps'>): string[] {
  const chosen = (r.steps ?? []).filter((id) => r.nodes.some((n) => n.id === id));
  return chosen.length ? chosen : mainSteps(r.nodes, r.edges);
}

export const stepLabel = (n: FlowNode): string => (n.type === 'setField' && n.data.fieldLabel?.trim() ? `Respondeu: ${n.data.fieldLabel.trim()}` : blockTitle(n));

export interface FunnelRow {
  key: string;
  label: string;
  people: number;
  /** De quem entrou, 0 a 100. */
  share: number;
}

export function funnelOf(r: FlowResults): FunnelRow[] {
  const rows = [
    { key: 'entered', label: 'Entraram', people: r.entered },
    { key: 'replied', label: 'Responderam', people: r.replied },
    ...stepsOf(r).map((id) => ({ key: id, label: stepLabel(r.nodes.find((n) => n.id === id)!), people: r.people[id] ?? 0 })),
    { key: 'won', label: 'Fecharam', people: r.won },
  ];
  return rows.map((x) => ({ ...x, share: r.entered ? Math.round((x.people / r.entered) * 100) : 0 }));
}

/** Entre quais etapas vizinhas mais gente se perde. */
export function biggestDrop(rows: FunnelRow[]): { from: FunnelRow; to: FunnelRow; lost: number } | null {
  let worst: { from: FunnelRow; to: FunnelRow; lost: number } | null = null;
  for (let i = 1; i < rows.length; i++) {
    const lost = rows[i - 1].people - rows[i].people;
    if (lost > (worst?.lost ?? 0)) worst = { from: rows[i - 1], to: rows[i], lost };
  }
  return worst;
}

/** "42 min", "3 h 10 min", "2 dias". */
export function waitLabel(minutes: number): string {
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const total = Math.round(minutes);
  if (total < 48 * 60) return `${Math.floor(total / 60)} h${total % 60 ? ` ${total % 60} min` : ''}`;
  return `${Math.floor(total / 1440)} dias`;
}

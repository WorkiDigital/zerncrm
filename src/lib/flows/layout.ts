import { BLOCK_W, blockHeight, HEAD_H, outputY } from './blocks';
import type { FlowEdge, FlowNode } from './types';
import { outputsOf } from './validate';

/**
 * Botão Organizar: põe os blocos em colunas, na ordem em que a conversa acontece, sem sobrepor.
 * Só muda a posição; textos e ligações ficam como estão.
 */

const GAP_X = 96;
const GAP_Y = 36;
const SWEEPS = 8;
const LONG_STACK = 4;

/** Um bloco, ou uma fila de condições empilhadas (cada uma é o "Não" da anterior). */
interface Group {
  members: FlowNode[];
  height: number;
  /** Distância do topo do grupo até o topo de cada bloco. */
  offset: Map<string, number>;
  column: number;
  order: number;
  y: number;
}
interface Link {
  from: Group;
  to: Group;
  /** Altura da bolinha de saída e da entrada, contadas do topo de cada grupo. */
  out: number;
  in: number;
}

const average = (list: number[]) => list.reduce((s, v) => s + v, 0) / list.length;

export function arrange(nodes: FlowNode[], edges: FlowEdge[]): Map<string, { x: number; y: number }> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const port = (e: FlowEdge) => outputsOf(byId.get(e.source)!).findIndex((o) => (o.handle ?? '') === (e.sourceHandle ?? ''));
  const real = edges.filter((e) => byId.has(e.source) && byId.has(e.target));
  const outOf = new Map(nodes.map((n) => [n.id, [] as FlowEdge[]]));
  const into = new Map(nodes.map((n) => [n.id, [] as FlowEdge[]]));
  for (const e of real) {
    outOf.get(e.source)!.push(e);
    into.get(e.target)!.push(e);
  }
  for (const list of outOf.values()) list.sort((a, b) => port(a) - port(b));

  // 1. Ligações que voltam para um passo anterior não contam para decidir as colunas.
  const forward: FlowEdge[] = [];
  const state = new Map<string, 'open' | 'done'>();
  const visit = (id: string) => {
    state.set(id, 'open');
    for (const e of outOf.get(id)!) {
      if (state.get(e.target) === 'open') continue;
      forward.push(e);
      if (!state.has(e.target)) visit(e.target);
    }
    state.set(id, 'done');
  };
  const roots = [...nodes].sort((a, b) => Number(b.type === 'trigger') - Number(a.type === 'trigger'));
  for (const n of roots) if (!state.has(n.id)) visit(n.id);

  // 2. Condições em fila (só se chega nelas pelo "Não" da anterior) ficam uma embaixo da outra.
  const below = new Map<string, string>();
  const stacked = new Set<string>();
  for (const e of forward) {
    if (e.sourceHandle !== 'false') continue;
    const a = byId.get(e.source)!;
    const b = byId.get(e.target)!;
    if (a.type !== 'condition' || b.type !== 'condition' || into.get(b.id)!.length !== 1) continue;
    below.set(a.id, b.id);
    stacked.add(b.id);
  }
  const groupOf = new Map<string, Group>();
  const groups: Group[] = [];
  for (const n of nodes) {
    if (stacked.has(n.id)) continue;
    const g: Group = { members: [], height: 0, offset: new Map(), column: 0, order: 0, y: 0 };
    for (let id: string | undefined = n.id; id; id = below.get(id)) {
      const block = byId.get(id)!;
      const top = g.members.length ? g.height + GAP_Y : 0;
      g.members.push(block);
      g.offset.set(id, top);
      g.height = top + blockHeight(block);
      groupOf.set(id, g);
    }
    groups.push(g);
  }

  const linkOf = (e: FlowEdge): Link => {
    const from = groupOf.get(e.source)!;
    const to = groupOf.get(e.target)!;
    return { from, to, out: from.offset.get(e.source)! + outputY(byId.get(e.source)!, e.sourceHandle), in: to.offset.get(e.target)! + HEAD_H / 2 };
  };
  const all = real.map(linkOf).filter((l) => l.from !== l.to);

  // 3. Coluna de cada grupo: quantos passos, pelo caminho mais curto, desde o começo. O caminho mais comprido
  // espalharia o desenho por dezenas de colunas quando várias perguntas levam aos mesmos blocos.
  const next = new Map(groups.map((g) => [g, [] as Group[]]));
  for (const e of real) {
    const [from, to] = [groupOf.get(e.source)!, groupOf.get(e.target)!];
    if (from !== to) next.get(from)!.push(to);
  }
  const reached = new Set<Group>();
  for (const root of roots) {
    let level = [groupOf.get(root.id)!].filter((g) => !reached.has(g));
    level.forEach((g) => reached.add(g));
    for (let column = 0; level.length; column++) {
      const after: Group[] = [];
      for (const g of level) {
        g.column = column;
        for (const to of next.get(g)!) {
          if (reached.has(to)) continue;
          reached.add(to);
          after.push(to);
        }
      }
      level = after;
    }
  }
  const links = all.filter((l) => l.to.column > l.from.column);
  const columns: Group[][] = [];
  for (const g of groups) (columns[g.column] ??= []).push(g);
  const used = columns.filter(Boolean);

  // Bloco solto (ainda sem ligação) vai para o fim, para não atrapalhar o caminho.
  const loose = (g: Group) => g.members.every((m) => m.type !== 'trigger' && !into.get(m.id)!.length && !outOf.get(m.id)!.length);

  // 4. Ordem dentro da coluna: perto de quem chama, respeitando a ordem dos botões.
  used.forEach((col) => col.forEach((g, i) => (g.order = i)));
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const back = sweep % 2 === 1;
    for (const col of back ? [...used].reverse() : used) {
      const key = new Map(
        col.map((g) => {
          const near = links.filter((l) => (back ? l.from : l.to) === g);
          const value = near.length
            ? average(near.map((l) => (back ? l.to.order + l.in / 1e4 : l.from.order + l.out / (l.from.height + 1))))
            : loose(g)
              ? Infinity
              : g.order;
          // Uma fila comprida no meio da coluna afastaria os vizinhos: ela vai para o pé da coluna.
          return [g, g.members.length >= LONG_STACK ? Number.MAX_SAFE_INTEGER : value];
        }),
      );
      col.sort((a, b) => key.get(a)! - key.get(b)! || a.order - b.order);
      col.forEach((g, i) => (g.order = i));
    }
  }

  // 5. Altura: cada bloco tenta ficar em linha reta com quem liga nele; os de uma coluna não se sobrepõem.
  const place = (col: Group[], wanted: (g: Group) => number | null) => {
    // Junta em pacotes os que disputariam o mesmo lugar e centraliza o pacote na altura média desejada.
    const packs: { items: Group[]; tops: number[]; top: number; height: number }[] = [];
    for (const g of col) {
      const want = wanted(g) ?? (packs.length ? packs.at(-1)!.top + packs.at(-1)!.height + GAP_Y : 0);
      let pack = { items: [g], tops: [want], top: want, height: g.height };
      while (packs.length && packs.at(-1)!.top + packs.at(-1)!.height + GAP_Y > pack.top) {
        const prev = packs.pop()!;
        const shift = prev.height + GAP_Y;
        const tops = [...prev.tops, ...pack.tops.map((t) => t - shift)];
        pack = { items: [...prev.items, ...pack.items], tops, top: average(tops), height: shift + pack.height };
      }
      packs.push(pack);
    }
    for (const p of packs) {
      let y = p.top;
      for (const g of p.items) {
        g.y = y;
        y += g.height + GAP_Y;
      }
    }
  };
  const fromLeft = (g: Group) => {
    const near = links.filter((l) => l.to === g);
    return near.length ? average(near.map((l) => l.from.y + l.out - l.in)) : null;
  };
  const fromRight = (g: Group) => {
    const near = links.filter((l) => l.from === g);
    return near.length ? average(near.map((l) => l.to.y + l.in - l.out)) : null;
  };
  used.forEach((col) => place(col, fromLeft));
  [...used].reverse().forEach((col) => place(col, fromRight));
  used.forEach((col) => place(col, fromLeft));

  // O começo do fluxo continua onde estava, para a tela não "pular".
  const start = roots[0];
  if (!start) return new Map();
  const origin = { x: start.position.x, y: start.position.y };
  const base = groupOf.get(start.id)!;
  const result = new Map<string, { x: number; y: number }>();
  used.forEach((col, i) => {
    for (const g of col) {
      for (const m of g.members) {
        result.set(m.id, { x: origin.x + i * (BLOCK_W + GAP_X), y: Math.round(origin.y + g.y - base.y + g.offset.get(m.id)!) });
      }
    }
  });
  return result;
}

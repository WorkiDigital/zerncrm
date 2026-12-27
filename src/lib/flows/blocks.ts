import { INVALID, replyTexts, TIMEOUT, TYPE_LABEL, type FlowEdge, type FlowNode, type FlowNodeData, type NodeType } from './types';
import { outputsOf } from './validate';

/** O que a tela precisa saber de cada bloco: cor, ajuda, resumo, tamanho e valores iniciais. */

export const BLOCK_COLOR: Record<NodeType, string> = {
  trigger: '#2f6f4f',
  message: '#2c5f8a',
  question: '#2c5f8a',
  commentReply: '#2c5f8a',
  delay: '#6b4f9e',
  condition: '#6b4f9e',
  split: '#6b4f9e',
  goTo: '#6b4f9e',
  setField: '#6b6455',
  tag: '#6b6455',
  handoff: '#97321a',
  optOut: '#97321a',
  lead: '#b8893a',
};

export const BLOCK_HELP: Record<NodeType, string> = {
  trigger: 'O que faz o fluxo começar: uma palavra em comentário ou na mensagem.',
  message: 'Fala com a pessoa no privado ou, depois das 24 horas, com um modelo do WhatsApp.',
  question: 'Envia a pergunta e espera a pessoa responder.',
  commentReply: 'Responde em público, embaixo do comentário da pessoa, com até 3 textos sorteados.',
  delay: 'Segura o fluxo por minutos, horas ou dias.',
  condition: 'Separa o caminho conforme a resposta, uma etiqueta, um campo guardado ou se a pessoa segue a conta.',
  split: 'Divide as pessoas em caminhos diferentes para comparar.',
  goTo: 'Continua em outro fluxo que esteja no ar.',
  setField: 'Guarda a última resposta da pessoa. Se for telefone ou e-mail, confere o formato.',
  tag: 'Coloca ou tira uma etiqueta.',
  handoff: 'Para o robô nesta conversa por 24 horas e deixa com a equipe.',
  optOut: 'A pessoa deixa de receber mensagens automáticas.',
  lead: 'Cria o card no funil escolhido ou atualiza o card que já existe.',
};

/** Blocos do dia a dia primeiro; o resto fica em "Mais blocos". */
export const PALETTE: NodeType[] = ['message', 'question', 'setField', 'condition', 'delay', 'tag', 'handoff', 'lead'];
export const MORE_BLOCKS: NodeType[] = ['commentReply', 'split', 'goTo', 'optOut'];

const DEFAULTS: Partial<Record<NodeType, FlowNodeData>> = {
  trigger: { trigger: 'keyword', keywords: [] },
  message: { messages: [{ text: '' }] },
  question: { messages: [{ text: '' }] },
  delay: { amount: 1, unit: 'hours' },
  condition: { logic: 'and', conditions: [{ field: 'message', op: 'contains', value: '' }] },
  split: { paths: [{ id: 'a', name: 'A', weight: 50 }, { id: 'b', name: 'B', weight: 50 }] },
  setField: { fieldType: 'text' },
  lead: { tagIds: [] },
};

/** O que a lista de blocos põe no arraste para o quadro reconhecer. */
export const DRAG_TYPE = 'application/x-zerncrm-bloco';

export const newId = (): string => Math.random().toString(36).slice(2, 10);

export const newBlock = (type: NodeType, position: { x: number; y: number }, data?: FlowNodeData): FlowNode => ({
  id: newId(),
  type,
  position,
  data: { ...structuredClone(DEFAULTS[type] ?? {}), ...data },
});

export const newEdge = (source: string, target: string, sourceHandle?: string | null): FlowEdge => ({
  id: newId(),
  source,
  target,
  sourceHandle: sourceHandle ?? null,
});

/** Liga dois blocos. Cada saída leva a um lugar só: a ligação nova substitui a antiga. */
export function connect(edges: FlowEdge[], source: string, target: string | null, handle?: string | null): FlowEdge[] {
  const rest = edges.filter((e) => e.source !== source || (e.sourceHandle || null) !== (handle || null));
  return target ? [...rest, newEdge(source, target, handle)] : rest;
}

/** Tira ligações de blocos ou saídas que não existem mais (botão apagado, por exemplo). */
export function cleanEdges(nodes: FlowNode[], edges: FlowEdge[]): FlowEdge[] {
  const outs = new Map(nodes.map((n) => [n.id, new Set(outputsOf(n).map((o) => o.handle ?? ''))]));
  return edges.filter((e) => outs.has(e.target) && outs.get(e.source)?.has(e.sourceHandle ?? ''));
}

// ── Tamanho e saídas, iguais no cartão e nas linhas ──

export const BLOCK_W = 200;
export const HEAD_H = 84;
export const OUT_H = 26;

export const hasRows = (n: FlowNode): boolean => outputsOf(n).some((o) => o.label);
export const blockHeight = (n: FlowNode): number => HEAD_H + (hasRows(n) ? outputsOf(n).length * OUT_H + 6 : 0);
export function outputY(n: FlowNode, handle?: string | null): number {
  if (!hasRows(n)) return HEAD_H / 2;
  const i = Math.max(0, outputsOf(n).findIndex((o) => (o.handle ?? '') === (handle ?? '')));
  return HEAD_H + i * OUT_H + OUT_H / 2;
}

type At = { x: number; y: number };
/**
 * Pontas de uma ligação: sai sempre da bolinha da saída e chega sempre na entrada, à esquerda do outro bloco.
 * `centerX` e `centerY` dizem onde a linha dobra: logo depois da bolinha e, quando ela volta para trás, no vão entre os blocos.
 */
export function lineEnds(a: FlowNode, from: At, b: FlowNode, to: At, handle?: string | null) {
  const i = Math.max(0, outputsOf(a).findIndex((o) => (o.handle ?? '') === (handle ?? '')));
  const sx = from.x + BLOCK_W;
  const tx = to.x;
  // Saídas do mesmo bloco dobram em pontos diferentes para uma linha não cobrir a outra.
  const offset = 18 + (i % 4) * 8;
  const aBottom = from.y + blockHeight(a);
  const bBottom = to.y + blockHeight(b);
  // No mesmo vão, quem sobe passa por baixo de quem desce.
  const lane = (top: number, bottom: number, shift: number) => (top + bottom) / 2 + shift * Math.min(8, (bottom - top) / 4);
  const centerY =
    to.y >= aBottom ? lane(aBottom, to.y, (i % 3) - 1) : from.y >= bBottom ? lane(bBottom, from.y, 1) : Math.max(aBottom, bBottom) + offset;
  return { sx, sy: from.y + outputY(a, handle), tx, ty: to.y + HEAD_H / 2, offset, centerX: sx + Math.min(offset, Math.max(0, tx - sx) / 2), centerY };
}

const SHORT = 24;
/**
 * Caminho da ligação, em retas. O jeito simples vem primeiro; se ele passaria por trás de algum bloco,
 * a linha dá a volta por cima ou por baixo. Uma linha escondida parece terminar no bloco errado.
 */
export function lineRoute(a: FlowNode, from: At, b: FlowNode, to: At, handle: string | null, blocks: FlowNode[]): At[] {
  const { sx, sy, tx, ty, offset, centerX, centerY } = lineEnds(a, from, b, to, handle);
  const start = { x: sx, y: sy };
  const end = { x: tx, y: ty };
  const box = (n: FlowNode, at: At, pad: number) => ({ left: at.x - pad, right: at.x + BLOCK_W + pad, top: at.y - pad, bottom: at.y + blockHeight(n) + pad });
  // Nas próprias pontas a linha encosta na borda; dos outros blocos ela guarda distância.
  const boxes = [box(a, from, -1), box(b, to, -1), ...blocks.filter((n) => n.id !== a.id && n.id !== b.id).map((n) => box(n, n.position, 4))];
  const clear = (points: At[]) =>
    points.slice(1).every((q, i) => {
      const p = points[i];
      return !boxes.some((r) => Math.max(p.x, q.x) > r.left && Math.min(p.x, q.x) < r.right && Math.max(p.y, q.y) > r.top && Math.min(p.y, q.y) < r.bottom);
    });
  const ahead = tx - sx >= SHORT;
  const before = ahead ? Math.max(centerX, tx - offset) : tx - offset;
  const bend = (x: number): At[] => [start, { x, y: sy }, { x, y: ty }, end];
  const around = (y: number): At[] => {
    const x = ahead ? centerX : sx + offset;
    return [start, { x, y: sy }, { x, y }, { x: before, y }, { x: before, y: ty }, end];
  };
  const simple = ahead ? [bend(centerX), bend(before)] : [around(centerY)];
  const lanes = boxes.flatMap((r) => [r.top - offset, r.bottom + offset]).sort((p, q) => Math.abs(sy - p) + Math.abs(p - ty) - Math.abs(sy - q) - Math.abs(q - ty));
  return simple.find(clear) ?? lanes.map(around).find(clear) ?? simple[0];
}

/** Retas com os cantos arredondados, no formato do SVG. */
export function linePath(points: At[], radius = 10): string {
  const list = points.filter((p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
  const toward = (p: At, q: At, d: number) => {
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    return `${p.x + ((q.x - p.x) * d) / len} ${p.y + ((q.y - p.y) * d) / len}`;
  };
  return list
    .map((p, i) => {
      const [prev, next] = [list[i - 1], list[i + 1]];
      if (!prev) return `M ${p.x} ${p.y}`;
      if (!next) return `L ${p.x} ${p.y}`;
      const r = Math.min(radius, Math.hypot(p.x - prev.x, p.y - prev.y) / 2, Math.hypot(next.x - p.x, next.y - p.y) / 2);
      return `L ${toward(p, prev, r)} Q ${p.x} ${p.y} ${toward(p, next, r)}`;
    })
    .join(' ');
}

/** Último bloco do caminho principal: a saída normal ou, se não houver, o primeiro botão ligado. */
export function lastInLine(nodes: FlowNode[], edges: FlowEdge[]): FlowNode | undefined {
  let at = nodes.find((n) => n.type === 'trigger');
  const seen = new Set<string>();
  while (at && !seen.has(at.id)) {
    seen.add(at.id);
    const outs = edges.filter((e) => e.source === at!.id && e.sourceHandle !== TIMEOUT && e.sourceHandle !== INVALID);
    const edge = outs.find((e) => !e.sourceHandle) ?? outs[0];
    const next = edge && nodes.find((n) => n.id === edge.target);
    if (!next) break;
    at = next;
  }
  return at;
}

/** Lugar livre perto de onde o bloco deveria entrar. */
export function freeSpot(nodes: FlowNode[], want: { x: number; y: number }): { x: number; y: number } {
  const spot = { ...want };
  const hit = () =>
    nodes.find((n) => Math.abs(n.position.x - spot.x) < BLOCK_W + 10 && spot.y < n.position.y + blockHeight(n) + 10 && spot.y + HEAD_H + 10 > n.position.y);
  for (let i = 0, n = hit(); n && i < 200; i++, n = hit()) spot.y = n.position.y + blockHeight(n) + 40;
  return spot;
}

// ── Resumo de uma linha no cartão ──

export interface Names {
  stage: (id?: string) => string | undefined;
  tag: (id?: string) => string | undefined;
  flow: (id?: string) => string | undefined;
  account: (id?: string) => string | undefined;
}

const UNIT: Record<string, [string, string]> = {
  seconds: ['segundo', 'segundos'],
  minutes: ['minuto', 'minutos'],
  hours: ['hora', 'horas'],
  days: ['dia', 'dias'],
};
export const durationLabel = (amount?: number, unit?: string): string => {
  const [one, many] = UNIT[unit ?? 'minutes'];
  return `${amount ?? 0} ${amount === 1 ? one : many}`;
};

const words = (d: FlowNodeData) => (d.keywords ?? []).map((k) => k.value.trim()).filter(Boolean).join(', ');

export function blockTitle(n: FlowNode): string {
  if (n.data.label?.trim()) return n.data.label.trim();
  if (n.type !== 'trigger') return TYPE_LABEL[n.type];
  const w = words(n.data);
  switch (n.data.trigger ?? 'keyword') {
    case 'comment':
      return w ? `Comentou ${w}` : 'Comentou qualquer coisa';
    case 'first':
      return 'Primeira mensagem';
    case 'any':
      return 'Qualquer mensagem';
    default:
      return w ? `Escreveu ${w}` : 'Escreveu a palavra';
  }
}

export function blockSummary(n: FlowNode, names: Names): string {
  const d = n.data;
  switch (n.type) {
    case 'trigger':
      if (d.trigger === 'comment' && d.posts) return d.posts.length === 1 ? 'Em 1 post marcado' : `Em ${d.posts.length} posts marcados`;
      return d.accountId ? (names.account(d.accountId) ?? 'Conta não encontrada') : 'Qualquer conta';
    case 'message':
    case 'question': {
      if (n.type === 'message' && d.via === 'template') return d.template?.name ? `Modelo: ${d.template.name}` : 'Escolha o modelo';
      const first = d.messages?.find((m) => m.text?.trim() || m.mediaUrl);
      return first ? first.text?.trim() || 'Mídia' : 'Escreva o texto';
    }
    case 'commentReply':
      return replyTexts(d).length > 1 ? `Sorteia ${replyTexts(d).length} respostas` : replyTexts(d)[0] || 'Escreva a resposta';
    case 'delay':
      return durationLabel(d.amount, d.unit);
    case 'condition':
      if (d.conditions?.length === 1 && d.conditions[0].field === 'follows') return d.conditions[0].op === 'notEquals' ? 'Não segue a conta' : 'Segue a conta';
      return `${d.conditions?.length ?? 0} ${d.conditions?.length === 1 ? 'regra' : 'regras'}`;
    case 'split':
      return (d.paths ?? []).map((p) => `${p.weight}%`).join(' / ');
    case 'setField':
      return d.fieldLabel || d.field || 'Escolha o campo';
    case 'tag':
      return `${d.remove ? 'Tira' : 'Coloca'}: ${names.tag(d.tagId) ?? 'escolha a etiqueta'}`;
    case 'lead':
      return names.stage(d.stageId) ?? 'Escolha o funil';
    case 'goTo':
      return names.flow(d.flowId) ?? 'Escolha o fluxo';
    case 'handoff':
      return 'Robô para por 24 horas';
    case 'optOut':
      return 'Até escrever VOLTAR';
  }
}

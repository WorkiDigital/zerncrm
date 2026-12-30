import type { TemplateComponent, ZernioTemplate } from '../types';
import library from './library.json';

/** Modelo do WhatsApp em construção: o que a pessoa escreve, a conferência e o formato que a Zernio espera. */

export type DraftButtonType = 'url' | 'phone_number' | 'quick_reply';
export interface DraftButton {
  type: DraftButtonType;
  text: string;
  /** Endereço (url) ou telefone com DDD (phone_number). */
  value: string;
}

export interface TemplateDraft {
  name: string;
  category: 'UTILITY' | 'MARKETING';
  header: string;
  body: string;
  footer: string;
  /** Um exemplo por variável, na ordem. A Meta usa para analisar. */
  examples: string[];
  buttons: DraftButton[];
  /** Nome na biblioteca da Meta: o texto é fixo e só os destinos dos botões mudam. */
  library?: string;
}

export interface LibraryTemplate {
  name: string;
  suggested: string;
  use: string;
  group: string;
  header: string;
  body: string;
  footer: string;
  examples: string[];
  buttons: { type: DraftButtonType; text: string }[];
}

/** Textos da biblioteca da Meta em português, copiados em 26/12/2026. Ficaram de fora os que pedem recurso que o CRM não tem. */
export const LIBRARY = library as LibraryTemplate[];

export const LANGUAGE = 'pt_BR';
export const MAX_BUTTONS = 3;
export const EMPTY_DRAFT: TemplateDraft = { name: '', category: 'UTILITY', header: '', body: '', footer: '', examples: [], buttons: [] };

/** Regra da Meta para o nome: letras minúsculas, números e _, começando por letra. */
export const templateSlug = (text: string): string =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 200);

const VAR = /\{\{\s*([^{}]*?)\s*\}\}/g;
export const variablesOf = (body: string): string[] => [...body.matchAll(VAR)].map((m) => m[1]);

export const fillVariables = (body: string, values: string[]): string => {
  let i = 0;
  return body.replace(VAR, (token) => values[i++]?.trim() || token);
};

export const fromLibrary = (t: LibraryTemplate): TemplateDraft => ({
  name: t.suggested, category: 'UTILITY', header: t.header, body: t.body, footer: t.footer, examples: [...t.examples],
  buttons: t.buttons.map((b) => ({ ...b, value: '' })), library: t.name,
});

const part = (t: Pick<ZernioTemplate, 'components'>, type: string): TemplateComponent | undefined => t.components?.find((c) => (c.type ?? '').toLowerCase() === type);

/** Recomeça de um modelo recusado, com outro nome: a Meta não deixa repetir. */
export function fromTemplate(t: ZernioTemplate): TemplateDraft {
  const body = part(t, 'body');
  const example = (body?.example as { body_text?: string[][] } | undefined)?.body_text?.[0] ?? [];
  const text = body?.text ?? '';
  return {
    name: `${t.name}_2`,
    category: t.category === 'MARKETING' ? 'MARKETING' : 'UTILITY',
    header: part(t, 'header')?.text ?? '',
    body: text,
    footer: part(t, 'footer')?.text ?? '',
    examples: variablesOf(text).map((_v, i) => example[i] ?? ''),
    buttons: (part(t, 'buttons')?.buttons ?? []).slice(0, MAX_BUTTONS).flatMap((b): DraftButton[] => {
      const type = (b.type ?? '').toLowerCase();
      if (type !== 'url' && type !== 'phone_number' && type !== 'quick_reply') return [];
      return [{ type, text: b.text ?? '', value: type === 'url' ? (b.url ?? '') : ((b as { phone_number?: string }).phone_number ?? '') }];
    }),
  };
}

/** Só estes podem ir em um fluxo: sem imagem no topo e sem variável fora do texto principal. */
export function usableInFlow(t: ZernioTemplate): boolean {
  if (t.status !== 'APPROVED' || !part(t, 'body')?.text) return false;
  const header = part(t, 'header');
  if (header && ((header.format ?? 'text').toLowerCase() !== 'text' || variablesOf(header.text ?? '').length > 0)) return false;
  return !(part(t, 'buttons')?.buttons ?? []).some((b) => {
    const type = (b.type ?? '').toLowerCase();
    return !['url', 'phone_number', 'quick_reply'].includes(type) || variablesOf(b.url ?? '').length > 0;
  });
}
export const bodyOf = (t: ZernioTemplate): string => part(t, 'body')?.text ?? '';

const isUrl = (v: string) => /^https:\/\/[^\s{}]+\.[^\s{}]+$/i.test(v.trim());
const phoneOf = (v: string): string | null => {
  const digits = v.replace(/\D/g, '');
  const full = v.trim().startsWith('+') ? digits : digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  return full.length >= 12 && full.length <= 15 ? `+${full}` : null;
};

/** O que falta antes de mandar para a Meta. Vazio: pode enviar. */
export function draftProblems(d: TemplateDraft): string[] {
  const out: string[] = [];
  if (!/^[a-z][a-z0-9_]*$/.test(d.name)) out.push('Dê um nome ao modelo.');
  const known = d.library ? LIBRARY.find((t) => t.name === d.library) : null;
  if (d.library && !known) out.push('Este modelo não está mais na biblioteca.');
  if (known && known.buttons.some((b, i) => d.buttons[i]?.type !== b.type)) out.push('Os botões não são os deste modelo da biblioteca.');
  if (!d.library) {
    const body = d.body.trim();
    const vars = variablesOf(body);
    if (!body) out.push('Escreva a mensagem.');
    if (body.length > 1024) out.push('A mensagem passa de 1.024 letras.');
    if (/^\{\{/.test(body) || /\}\}$/.test(body)) out.push('A mensagem não pode começar nem terminar com uma variável.');
    if (vars.some((v, i) => v !== String(i + 1))) out.push('As variáveis precisam estar em ordem: {{1}}, {{2}}, {{3}}, sem repetir.');
    if (vars.some((_v, i) => !d.examples[i]?.trim())) out.push('Escreva um exemplo para cada variável.');
    if (d.header.length > 60 || d.footer.length > 60) out.push('Título e rodapé podem ter até 60 letras.');
    if (variablesOf(d.header).length || variablesOf(d.footer).length) out.push('Variáveis só podem ficar na mensagem.');
    if (d.buttons.length > MAX_BUTTONS) out.push(`São até ${MAX_BUTTONS} botões.`);
  }
  for (const b of d.buttons) {
    if (!b.text.trim() || b.text.length > 25) out.push('Cada botão precisa de um nome de até 25 letras.');
    if (b.type === 'url' && !isUrl(b.value)) out.push(`O botão “${b.text}” precisa de um endereço que comece com https://.`);
    if (b.type === 'phone_number' && !phoneOf(b.value)) out.push(`O botão “${b.text}” precisa de um telefone com DDD.`);
  }
  return [...new Set(out)];
}

/** Corpo do POST /v1/whatsapp/templates. */
export function draftPayload(d: TemplateDraft, accountId: string): Record<string, unknown> {
  const base = { accountId, name: d.name, category: d.library ? 'UTILITY' : d.category, language: LANGUAGE };
  if (d.library) {
    const inputs = d.buttons
      .filter((b) => b.type !== 'quick_reply')
      .map((b) => (b.type === 'url' ? { type: 'url', url: { base_url: b.value.trim() } } : { type: 'phone_number', phone_number: phoneOf(b.value) }));
    return { ...base, library_template_name: d.library, ...(inputs.length ? { library_template_button_inputs: inputs } : {}) };
  }
  const vars = variablesOf(d.body);
  const components: Record<string, unknown>[] = [];
  if (d.header.trim()) components.push({ type: 'header', format: 'text', text: d.header.trim() });
  components.push({ type: 'body', text: d.body.trim(), ...(vars.length ? { example: { body_text: [vars.map((_v, i) => d.examples[i].trim())] } } : {}) });
  if (d.footer.trim()) components.push({ type: 'footer', text: d.footer.trim() });
  if (d.buttons.length)
    components.push({
      type: 'buttons',
      buttons: d.buttons.map((b) => ({
        type: b.type, text: b.text.trim(),
        ...(b.type === 'url' ? { url: b.value.trim() } : b.type === 'phone_number' ? { phone_number: phoneOf(b.value) } : {}),
      })),
    });
  return { ...base, components };
}

/** Lê o que veio da tela ou do banco sem confiar no formato. */
export function readDraft(v: unknown): TemplateDraft | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === 'string' ? x : '');
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  return {
    name: s(o.name), category: o.category === 'MARKETING' ? 'MARKETING' : 'UTILITY', header: s(o.header), body: s(o.body), footer: s(o.footer),
    examples: list(o.examples).map(s),
    buttons: list(o.buttons).flatMap((b): DraftButton[] => {
      const x = (b ?? {}) as Record<string, unknown>;
      return x.type === 'url' || x.type === 'phone_number' || x.type === 'quick_reply' ? [{ type: x.type, text: s(x.text), value: s(x.value) }] : [];
    }),
    ...(s(o.library) ? { library: s(o.library) } : {}),
  };
}

export type TemplateGroup = 'review' | 'approved' | 'rejected';
/** Situação da Meta → onde aparece na aba. Pausado e desativado também não podem ser enviados. */
export const groupOf = (status: string): TemplateGroup =>
  status === 'APPROVED' ? 'approved' : ['REJECTED', 'PAUSED', 'DISABLED'].includes(status) ? 'rejected' : 'review';

export const STATUS_LABEL: Record<string, string> = {
  APPROVED: 'Aprovado', PENDING: 'Em análise', IN_APPEAL: 'Em recurso', REJECTED: 'Recusado', PAUSED: 'Pausado', DISABLED: 'Desativado', PENDING_DELETION: 'Sendo excluído',
};

const REASONS: Record<string, string> = {
  INVALID_FORMAT: 'Formato inválido: confira as variáveis.', TAG_CONTENT_MISMATCH: 'O texto não combina com a categoria escolhida.',
  PROMOTIONAL: 'Texto promocional em um modelo que não é de marketing.', ABUSIVE_CONTENT: 'A Meta considerou o conteúdo abusivo.', SCAM: 'A Meta suspeitou de golpe.',
};
export function reasonOf(t: ZernioTemplate): string | null {
  const o = t as unknown as Record<string, unknown>;
  const raw = o.rejected_reason ?? o.rejectedReason ?? o.reason;
  return typeof raw === 'string' && raw && raw !== 'NONE' ? (REASONS[raw] ?? raw) : null;
}

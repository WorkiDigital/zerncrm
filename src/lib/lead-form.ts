/**
 * Parses the first WhatsApp message sent by a Meta native lead form
 * ("Olá! Preenchi seu formulário...\n\nPergunta: resposta\n...") into
 * question/answer pairs, preserving order.
 */
export type FormAnswers = Record<string, string>;

export const FORM_MARKER = /preenchi seu formul[aá]rio/i;

export function parseLeadForm(text: string | null | undefined): FormAnswers | null {
  if (!text || !FORM_MARKER.test(text)) return null;
  const answers: FormAnswers = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Questions end with "?" then ": answer"; short labels ("Email: x") use the first ": ".
    const q = line.indexOf('?: ');
    const sep = q >= 0 ? q + 1 : line.indexOf(': ');
    if (sep <= 0) continue;
    const key = line.slice(0, sep).trim();
    const value = line.slice(sep + 2).trim();
    if (key && value) answers[key] = value;
  }
  return Object.keys(answers).length >= 2 ? answers : null;
}

export interface FormHighlights {
  formation?: string;
  revenue?: string;
  city?: string;
  callTime?: string;
  instagram?: string;
  challenge?: string;
}

const HIGHLIGHT_PATTERNS: [keyof FormHighlights, RegExp][] = [
  ['formation', /forma[cç][aã]o/i],
  ['revenue', /faturamento/i],
  ['city', /cidade/i],
  ['callTime', /hor[aá]rio/i],
  ['instagram', /instagram/i],
  ['challenge', /desafio/i],
];

export function pickFormHighlights(answers: FormAnswers | null | undefined): FormHighlights {
  const out: FormHighlights = {};
  if (!answers) return out;
  for (const [key, value] of Object.entries(answers)) {
    for (const [field, pattern] of HIGHLIGHT_PATTERNS) {
      if (!out[field] && pattern.test(key)) out[field] = value;
    }
  }
  return out;
}

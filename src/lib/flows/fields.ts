import type { FieldType } from './types';

/** Minúsculas e sem acento: "Preço" e "preco" são a mesma palavra-chave. */
export const plain = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Nome escolhido na tela vira o código do campo: "Telefone (casa)" → telefone_casa. */
export const fieldSlug = (label: string): string =>
  plain(label).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

function isCpf(d: string): boolean {
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

/** Valor a guardar, ou null se a resposta não é do tipo pedido (ex.: "oi" para telefone). */
export function parseField(type: FieldType | undefined, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, '');
  switch (type) {
    case 'phone':
      return /^\+?[\d\s().-]+$/.test(v) && digits.length >= 10 && digits.length <= 13 ? digits : null;
    case 'cpf':
      return /^[\d\s.-]+$/.test(v) && isCpf(digits) ? digits : null;
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v.toLowerCase() : null;
    case 'number': {
      const n = v.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
      return n !== '' && Number.isFinite(Number(n)) ? n : null;
    }
    default:
      return v.slice(0, 2000);
  }
}

const LINK = /https?:|www\.|\p{L}[\p{L}\p{N}-]*\.(com|net|org|br|me|ly|link|site|online|app|io|info|shop|store|xyz|top|club|live|page|gl|gg|co|cc)\b/iu;
/** Texto que a pessoa escreveu e parece ter um link. */
export const hasLink = (text: string): boolean => LINK.test(text);

const TITLES = new Set(['dr', 'dra', 'sr', 'sra', 'prof', 'profa', 'doutor', 'doutora']);
/**
 * Nome que pode ir em um modelo pelo número oficial: só o primeiro nome. O nome do perfil é a pessoa que escolhe,
 * então link, telefone ou frase não passam; no lugar vai "cliente". Vazio continua vazio.
 */
export function firstName(raw: string): string {
  const text = raw.normalize('NFKC').trim();
  if (!text) return '';
  if (hasLink(text) || /\d{4}/.test(text.replace(/[\s().-]/g, ''))) return 'cliente';
  const word = (text.match(/[\p{L}\p{M}][\p{L}\p{M}'’-]*/gu) ?? []).find((w) => !TITLES.has(plain(w))) ?? '';
  if (word.length < 2 || word.length > 20) return 'cliente';
  return word === word.toUpperCase() || word === word.toLowerCase() ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word;
}

import type { Lead } from './crm-types';

/**
 * Janela de entrada grátis da Meta (conversas que começam em anúncio que abre o WhatsApp):
 * se a empresa responde em até 24 h à primeira mensagem do lead, abre-se uma janela de até
 * 7 dias, contada a partir da resposta. Dentro dela, mensagens de marketing, utilidade,
 * autenticação e serviço não são cobradas pela Meta. Só vale para quem chega pelo app do
 * WhatsApp (Android ou iOS).
 */
const HOUR = 3_600_000;
export const REPLY_LIMIT_MS = 24 * HOUR;
export const FREE_WINDOW_MS = 7 * 24 * HOUR;
/** A janela "fecha em breve" quando falta menos que isso. */
export const CLOSING_SOON_MS = 24 * HOUR;

export type FreeWindow =
  /** O lead não veio de anúncio: não existe janela grátis. */
  | { kind: 'not_ad' }
  /** Ainda não lemos as mensagens do lead. */
  | { kind: 'unknown' }
  /** Responder antes do prazo abre a janela grátis. */
  | { kind: 'awaiting_reply'; deadline: Date; msLeft: number }
  | { kind: 'open'; closesAt: Date; msLeft: number; closingSoon: boolean }
  | { kind: 'closed'; closedAt: Date }
  /** A primeira resposta passou de 24 h: não houve janela grátis. */
  | { kind: 'missed' };

export type WindowFilter = '' | 'open' | 'closing' | 'awaiting';

type WindowLead = Pick<Lead, 'source' | 'first_inbound_at' | 'first_reply_at'>;

export function isAdLead(lead: Pick<Lead, 'source'>): boolean {
  const s = lead.source;
  return !!(s && (s.adId || s.campaignName || s.sourceUrl));
}

function ms(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

export function freeWindow(lead: WindowLead, now: Date = new Date()): FreeWindow {
  if (!isAdLead(lead)) return { kind: 'not_ad' };
  const inbound = ms(lead.first_inbound_at);
  if (inbound === null) return { kind: 'unknown' };
  const t = now.getTime();
  const reply = ms(lead.first_reply_at);

  if (reply === null) {
    const deadline = inbound + REPLY_LIMIT_MS;
    return t < deadline
      ? { kind: 'awaiting_reply', deadline: new Date(deadline), msLeft: deadline - t }
      : { kind: 'missed' };
  }
  if (reply - inbound > REPLY_LIMIT_MS) return { kind: 'missed' };

  const closes = reply + FREE_WINDOW_MS;
  if (t >= closes) return { kind: 'closed', closedAt: new Date(closes) };
  return {
    kind: 'open',
    closesAt: new Date(closes),
    msLeft: closes - t,
    closingSoon: closes - t <= CLOSING_SOON_MS,
  };
}

/** "3 d 4 h", "5 h 10 min", "40 min". */
export function formatTimeLeft(msLeft: number): string {
  const totalMin = Math.max(0, Math.floor(msLeft / 60_000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  return `${Math.max(1, m)} min`;
}

export type WindowTone = 'green' | 'amber' | 'muted';

export interface WindowLabel {
  text: string;
  tone: WindowTone;
  title: string;
}

/** Texto curto para o selo do lead; `null` quando não há nada útil a mostrar. */
export function describeWindow(w: FreeWindow): WindowLabel | null {
  switch (w.kind) {
    case 'open':
      return w.closingSoon
        ? {
            text: `Fecha em ${formatTimeLeft(w.msLeft)}`,
            tone: 'amber',
            title: 'A janela grátis da Meta está fechando. Mensagens de dentro dela não são cobradas.',
          }
        : {
            text: `Grátis ${formatTimeLeft(w.msLeft)}`,
            tone: 'green',
            title: 'Janela grátis da Meta aberta: mensagens de dentro dela não são cobradas.',
          };
    case 'awaiting_reply':
      return {
        text: `Responda em ${formatTimeLeft(w.msLeft)}`,
        tone: 'amber',
        title: 'Responder dentro desse prazo abre a janela grátis de até 7 dias.',
      };
    case 'closed':
      return {
        text: 'Janela encerrada',
        tone: 'muted',
        title: 'A janela grátis de 7 dias acabou. Novas mensagens seguem as regras normais da Meta.',
      };
    case 'missed':
      return {
        text: 'Sem janela grátis',
        tone: 'muted',
        title: 'A primeira resposta saiu depois de 24 h, então a janela grátis não abriu.',
      };
    default:
      return null;
  }
}

/** Filtro do pipeline. Só faz sentido para leads de anúncio. */
export function matchesWindowFilter(w: FreeWindow, filter: WindowFilter): boolean {
  if (!filter) return true;
  if (filter === 'open') return w.kind === 'open';
  if (filter === 'closing') return w.kind === 'open' && w.closingSoon;
  return w.kind === 'awaiting_reply';
}

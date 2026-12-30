const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** No navegador vale o fuso da pessoa. O servidor roda em UTC e responde ao assistente (MCP): lá vale o de Brasília. */
const TIME_ZONE = typeof window === 'undefined' ? 'America/Sao_Paulo' : undefined;

/** Short relative time in Portuguese: "agora", "5 min", "3 h", "2 d", "12/03". */
export function timeAgoPt(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return '';
  const diff = now.getTime() - then.getTime();
  if (diff < MIN) return 'agora';
  if (diff < HOUR) return `${Math.floor(diff / MIN)} min`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} h`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} d`;
  return then.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TIME_ZONE });
}

export function formatDateTimePt(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
}

/** "R$ 1.500" (inteiro) ou "R$ 1.500,50". */
export function formatBRL(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Lê um valor digitado em reais: "1.500,50", "1500,5", "1500.50", "R$ 2.000".
 * Vazio => `null`. Texto que não é número => `NaN`.
 */
export function parseBRL(text: string): number | null {
  const t = text.replace(/R\$/gi, '').replace(/\s/g, '');
  if (!t) return null;
  let normalized: string;
  if (t.includes(',')) normalized = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) normalized = t.replace(/\./g, '');
  else normalized = t;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Math.round(Number(normalized) * 100) / 100;
}

/** Dias inteiros desde `iso` (0 = hoje). */
export function daysSince(iso: string | null | undefined, now: Date = new Date()): number {
  if (!iso) return 0;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((now.getTime() - then) / DAY));
}

export function stageAgeLabel(days: number): string {
  if (days <= 0) return 'hoje';
  return days === 1 ? '1 dia' : `${days} dias`;
}

/** Cor do alerta de lead parado na etapa: 3+ dias amarelo, 7+ dias vermelho. */
export function staleLevel(days: number): 'amber' | 'red' | null {
  if (days >= 7) return 'red';
  if (days >= 3) return 'amber';
  return null;
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function dayOffset(then: Date, now: Date): number {
  return Math.round((startOfDay(then) - startOfDay(now)) / DAY);
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** "hoje 14:30", "amanhã 09:00", "ontem 10:00", "qui 14:30", "05/01 09:00". */
export function formatDueLabel(
  iso: string | null | undefined,
  now: Date = new Date(),
  dateOnly = false,
): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const off = dayOffset(d, now);
  const time = dateOnly ? '' : ` ${hhmm(d)}`;
  if (off === 0) return `hoje${time}`;
  if (off === 1) return `amanhã${time}`;
  if (off === -1) return `ontem${time}`;
  if (off > 1 && off < 7) {
    const wd = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    return `${wd}${time}`;
  }
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}${time}`;
}

/** atrasada (já passou), hoje (ainda hoje) ou depois. */
export function dueState(
  iso: string | null | undefined,
  now: Date = new Date(),
  dateOnly = false,
): 'overdue' | 'today' | 'later' | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const off = dayOffset(d, now);
  // Data sem hora (evento do dia 16): só atrasa quando o dia já passou.
  if (dateOnly) return off < 0 ? 'overdue' : off === 0 ? 'today' : 'later';
  if (d.getTime() < now.getTime()) return 'overdue';
  return off === 0 ? 'today' : 'later';
}

/** ISO -> valor de <input type="datetime-local"> no fuso do navegador. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm(d)}`;
}

/** Valor de <input type="datetime-local"> -> ISO (ou `null` se vazio/inválido). */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO -> valor de <input type="date"> no fuso do navegador. */
export function toLocalDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Valor de <input type="date"> -> ISO ao meio-dia no fuso do navegador (nunca vira o dia anterior). */
export function fromLocalDate(value: string): string | null {
  if (!value) return null;
  const d = new Date(`${value}T12:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

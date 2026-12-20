'use client';

import { Clock } from 'lucide-react';
import { formatDateTimePt } from '@/lib/crm-format';
import type { Lead } from '@/lib/crm-types';
import { describeWindow, freeWindow, type FreeWindow, type WindowTone } from '@/lib/free-window';
import { cn } from '@/lib/utils';

const TONE: Record<WindowTone, string> = {
  green: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  amber: 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  muted: 'border-[var(--chat-border)] text-muted-foreground',
};

/** Selo com o relógio da janela grátis da Meta (só aparece para leads de anúncio). */
export function FreeWindowBadge({ lead, className }: { lead: Lead; className?: string }) {
  const label = describeWindow(freeWindow(lead));
  if (!label) return null;
  return (
    <span
      title={label.title}
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none',
        TONE[label.tone],
        className,
      )}
    >
      <Clock className="size-3 flex-none" />
      <span className="truncate">{label.text}</span>
    </span>
  );
}

function explain(w: FreeWindow): string {
  switch (w.kind) {
    case 'open':
      return `Fecha em ${formatDateTimePt(w.closesAt.toISOString())}. Enquanto estiver aberta, a Meta não cobra as mensagens enviadas a este lead.`;
    case 'awaiting_reply':
      return `Responda até ${formatDateTimePt(w.deadline.toISOString())} para abrir a janela grátis de até 7 dias.`;
    case 'closed':
      return `Encerrou em ${formatDateTimePt(w.closedAt.toISOString())}. Daqui em diante valem as regras normais da Meta.`;
    case 'missed':
      return 'A primeira resposta saiu depois de 24 h, então a janela grátis não abriu para este lead.';
    default:
      return '';
  }
}

/** Bloco do painel do lead: o selo e a explicação com data e hora. */
export function FreeWindowSection({ lead }: { lead: Lead }) {
  const w = freeWindow(lead);
  if (!describeWindow(w)) return null;
  return (
    <section className="space-y-1.5 rounded-lg border border-[var(--chat-border)] p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Janela grátis da Meta</h3>
        <FreeWindowBadge lead={lead} />
      </div>
      <p className="text-xs text-muted-foreground">{explain(w)}</p>
    </section>
  );
}

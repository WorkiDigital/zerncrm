'use client';

import { BellRing, Snowflake } from 'lucide-react';
import type { Lead } from '@/lib/crm-types';
import { describeRadar, radarState, type RadarCounts, type RadarFilter, type RadarTone } from '@/lib/radar';
import { cn } from '@/lib/utils';

const TONE: Record<RadarTone, string> = {
  amber: 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  red: 'border-destructive/50 bg-destructive/10 text-destructive',
};

/** Selo do Radar: há quanto tempo o lead espera nossa resposta ou parou de responder. */
export function RadarBadge({ lead, className }: { lead: Lead; className?: string }) {
  const state = radarState(lead);
  const label = describeRadar(state);
  if (!state || !label) return null;
  const Icon = state.kind === 'cooling' ? Snowflake : BellRing;
  return (
    <span
      title={label.title}
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs leading-none',
        TONE[label.tone],
        className,
      )}
    >
      <Icon className="size-3 flex-none" />
      <span className="truncate">{label.text}</span>
    </span>
  );
}

const CHIPS: { value: Exclude<RadarFilter, ''>; label: string; title: string; key: keyof RadarCounts }[] = [
  { value: 'waiting', label: 'Esperando resposta', title: 'O robô chamou a equipe, ou o lead escreveu há 1 h ou mais, e ninguém respondeu', key: 'waiting' },
  { value: 'late', label: 'Críticos', title: 'O robô chamou a equipe há 1 h ou mais, esperando há 24 h ou mais, ou sem retorno há 7 dias ou mais', key: 'late' },
  { value: 'cooling', label: 'Esfriando', title: 'Nossa última mensagem tem 2 dias ou mais e o lead não voltou', key: 'cooling' },
];

/** Faixa de resumo do Radar: três contadores que ligam e desligam o filtro. */
export function RadarStrip({
  counts,
  value,
  onChange,
}: {
  counts: RadarCounts;
  value: RadarFilter;
  onChange: (next: RadarFilter) => void;
}) {
  if (counts.waiting + counts.cooling + counts.late === 0 && !value) return null;
  return (
    <div
      role="group"
      aria-label="Radar de conversas"
      className="flex flex-none items-center gap-2 overflow-x-auto border-b border-[var(--chat-border)] bg-[var(--chat-surface)] px-4 py-1.5"
    >
      <span className="flex-none text-xs font-medium text-muted-foreground">Radar</span>
      {CHIPS.map((c) => {
        const on = value === c.value;
        const n = counts[c.key];
        return (
          <button
            key={c.value}
            type="button"
            title={c.title}
            aria-pressed={on}
            disabled={n === 0 && !on}
            onClick={() => onChange(on ? '' : c.value)}
            className={cn(
              'flex h-7 flex-none items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors disabled:opacity-50',
              on
                ? 'border-primary bg-primary/10 font-medium text-foreground'
                : 'border-[var(--chat-border)] text-muted-foreground hover:bg-[var(--chat-hover)]',
            )}
          >
            {c.label}
            <span
              className={cn(
                'rounded-full px-1.5 py-px text-xs leading-none tabular-nums',
                n > 0 && c.value === 'late' ? 'bg-destructive/15 text-destructive' : 'bg-muted text-foreground',
              )}
            >
              {n}
            </span>
          </button>
        );
      })}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useUsageSummary } from '@/hooks/useUsage';
import { formatCount, type UsageLevel } from '@/lib/usage';
import { cn } from '@/lib/utils';

export const LEVEL_BAR: Record<UsageLevel, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  critical: 'bg-red-500',
  over: 'bg-red-600',
};

export const LEVEL_TEXT: Record<UsageLevel, string> = {
  ok: 'text-muted-foreground',
  warn: 'text-amber-600 dark:text-amber-400',
  critical: 'text-red-600 dark:text-red-400',
  over: 'text-red-600 dark:text-red-400',
};

export function ProgressBar({ pct, level, className }: { pct: number; level: UsageLevel; className?: string }) {
  const width = Math.min(100, Math.max(pct > 0 ? 2 : 0, pct));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(100, pct))}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div className={cn('h-full rounded-full transition-[width]', LEVEL_BAR[level])} style={{ width: `${width}%` }} />
    </div>
  );
}

/** Linha do menu: mensagens enviadas no mês contra o limite grátis da Zernio. */
export function UsageMeterRow() {
  const s = useUsageSummary();
  if (!s) return <span className="text-xs text-muted-foreground">Consumo de mensagens…</span>;
  const { settings } = s.usage;
  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">Mensagens enviadas no mês</span>
        <span className={cn('font-medium tabular-nums', LEVEL_TEXT[s.level])}>
          {formatCount(s.total)} / {formatCount(settings.monthly_allowance)}
        </span>
      </div>
      <ProgressBar pct={s.pct} level={s.level} />
    </div>
  );
}

/** Bolinha no botão do menu quando o consumo pede atenção. */
export function UsageDot() {
  const s = useUsageSummary();
  if (!s || s.level === 'ok') return null;
  return (
    <span
      aria-hidden
      className={cn(
        'absolute top-1 right-1 size-2 rounded-full ring-2 ring-[var(--chat-surface)]',
        LEVEL_BAR[s.level],
      )}
    />
  );
}

/** Versão compacta para a barra do topo no computador: leva à seção Consumo de Resultados. */
export function UsagePill({ className }: { className?: string }) {
  const s = useUsageSummary();
  if (!s) return null;
  return (
    <Link
      href="/resultados#consumo"
      title="Mensagens enviadas no mês contra o limite grátis da Zernio"
      className={cn('flex h-9 w-36 flex-col justify-center gap-1.5 rounded-md px-2 hover:bg-accent', className)}
    >
      <span className="flex items-baseline justify-between gap-2 text-[11px] leading-none">
        <span className="text-muted-foreground">Enviadas</span>
        <span className={cn('font-medium tabular-nums', LEVEL_TEXT[s.level])}>
          {formatCount(s.total)}/{formatCount(s.usage.settings.monthly_allowance)}
        </span>
      </span>
      <ProgressBar pct={s.pct} level={s.level} className="h-1.5" />
    </Link>
  );
}

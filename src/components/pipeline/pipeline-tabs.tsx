'use client';

import type { Pipeline } from '@/lib/crm-types';
import { cn } from '@/lib/utils';

/** Abas para trocar de pipeline. Com um só pipeline não aparece nada. */
export function PipelineTabs({
  pipelines,
  activeId,
  counts,
  onSelect,
}: {
  pipelines: Pipeline[];
  activeId: string | null;
  /** Leads em andamento em cada pipeline. */
  counts: Map<string, number>;
  onSelect: (id: string) => void;
}) {
  if (pipelines.length < 2) return null;
  return (
    <nav aria-label="Pipelines" className="border-b border-[var(--chat-border)] px-4 pt-2">
      <ul className="flex gap-1 overflow-x-auto">
        {pipelines.map((p) => {
          const active = p.id === activeId;
          return (
            <li key={p.id} className="flex-none">
              <button
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(p.id)}
                className={cn(
                  '-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary font-medium text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {p.name}
                <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                  {counts.get(p.id) ?? 0}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

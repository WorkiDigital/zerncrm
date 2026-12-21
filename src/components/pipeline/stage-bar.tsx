'use client';

import { useEffect, useRef } from 'react';
import { stageAgeLabel } from '@/lib/crm-format';
import type { PipelineStage } from '@/lib/crm-types';
import { cn } from '@/lib/utils';

const FIRST = 'polygon(0 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 0 100%)';
const ARROW = 'polygon(0 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 0 100%, 8px 50%)';

/**
 * As etapas em andamento como setas lado a lado: as anteriores suaves, a atual em
 * destaque com "(N dias)" e as seguintes em cinza. Tocar numa seta move o lead.
 * Ganho e perda ficam no seletor de etapa, que pede o motivo.
 */
export function StageBar({
  stages,
  currentId,
  days,
  onMove,
}: {
  stages: PipelineStage[];
  currentId: string;
  days: number;
  onMove: (stageId: string) => void;
}) {
  const open = stages.filter((s) => s.kind === 'open');
  const index = open.findIndex((s) => s.id === currentId);
  const listRef = useRef<HTMLOListElement | null>(null);
  const currentRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    const cur = currentRef.current;
    if (!list || !cur) return;
    // Só na horizontal: scrollIntoView rolaria também a janela inteira.
    list.scrollLeft = cur.offsetLeft - (list.clientWidth - cur.offsetWidth) / 2;
  }, [currentId]);

  if (index < 0) return null;

  return (
    <nav aria-label="Etapas do funil">
      <p className="sr-only">
        Etapa {index + 1} de {open.length}
      </p>
      <ol ref={listRef} className="flex overflow-x-auto pb-0.5">
        {open.map((s, i) => {
          const state = i < index ? 'done' : i === index ? 'current' : 'next';
          return (
            <li
              key={s.id}
              ref={state === 'current' ? currentRef : undefined}
              className={cn('-ml-1.5 flex-none first:ml-0', state === 'current' ? 'min-w-36' : 'min-w-24')}
            >
              <button
                type="button"
                aria-current={state === 'current' ? 'step' : undefined}
                aria-label={state === 'current' ? `Etapa atual: ${s.name}` : `Mover para ${s.name}`}
                title={s.name}
                disabled={state === 'current'}
                onClick={() => onMove(s.id)}
                style={{ clipPath: i === 0 ? FIRST : ARROW }}
                className={cn(
                  'flex h-9 w-full items-center justify-center truncate px-4 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  state === 'done' && 'bg-primary/15 text-primary hover:bg-primary/25',
                  state === 'current' && 'bg-primary font-medium text-primary-foreground',
                  state === 'next' && 'bg-muted text-muted-foreground hover:bg-accent',
                )}
              >
                <span className="truncate">
                  {s.name}
                  {state === 'current' && ` · ${days <= 0 ? 'hoje' : stageAgeLabel(days)}`}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

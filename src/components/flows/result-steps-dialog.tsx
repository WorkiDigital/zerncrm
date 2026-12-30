'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { selectClass } from '@/components/pipeline/lead-sections';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useSaveResultSteps } from '@/hooks/useFlows';
import { MAX_STEPS, stepLabel } from '@/lib/flows/results';
import type { FlowNode } from '@/lib/flows/types';
import { cn } from '@/lib/utils';

/** Quais blocos contam como etapa no funil, e em que ordem. */
export function ResultStepsDialog({ flowId, nodes, current, custom, onClose }: { flowId: string; nodes: FlowNode[]; current: string[]; custom: boolean; onClose: () => void }) {
  const [steps, setSteps] = useState(current);
  const save = useSaveResultSteps(flowId);
  const name = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    return n ? stepLabel(n) : id;
  };
  const move = (i: number, by: number) =>
    setSteps((s) => {
      const next = [...s];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const submit = (list: string[]) => save.mutate(list, { onSuccess: onClose });
  const left = nodes.filter((n) => n.type !== 'trigger' && !steps.includes(n.id)).sort((a, b) => stepLabel(a).localeCompare(stepLabel(b), 'pt-BR'));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Etapas do funil</DialogTitle>
          <DialogDescription>Os blocos que mostram a pessoa avançando, na ordem. Isto não muda o fluxo.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-1.5">
          {steps.map((id, i) => (
            <li key={id} className="flex items-center gap-1 rounded-lg border border-[var(--chat-border)] py-0.5 pr-1 pl-3">
              <span className="min-w-0 flex-1 truncate text-sm">
                {i + 1}. {name(id)}
              </span>
              <Button variant="ghost" size="icon" className="size-10" disabled={!i} onClick={() => move(i, -1)} aria-label={`Subir ${name(id)}`}>
                <ArrowUp className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" className="size-10" disabled={i === steps.length - 1} onClick={() => move(i, 1)} aria-label={`Descer ${name(id)}`}>
                <ArrowDown className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" className="size-10" onClick={() => setSteps((s) => s.filter((x) => x !== id))} aria-label={`Tirar ${name(id)}`}>
                <X className="size-4" />
              </Button>
            </li>
          ))}
          {!steps.length && <li className="text-sm text-muted-foreground">Nenhuma etapa escolhida.</li>}
        </ol>
        {steps.length < MAX_STEPS ? (
          <select aria-label="Adicionar etapa" className={cn(selectClass, 'h-11 w-full')} value="" onChange={(e) => e.target.value && setSteps((s) => [...s, e.target.value])}>
            <option value="">Adicionar etapa…</option>
            {left.map((n) => (
              <option key={n.id} value={n.id}>
                {stepLabel(n)}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-muted-foreground">O limite é de {MAX_STEPS} etapas.</p>
        )}
        <DialogFooter>
          {custom && (
            <Button variant="ghost" className="h-11 sm:mr-auto" disabled={save.isPending} onClick={() => submit([])}>
              Usar as automáticas
            </Button>
          )}
          <Button className="h-11" disabled={save.isPending || !steps.length} onClick={() => submit(steps)}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

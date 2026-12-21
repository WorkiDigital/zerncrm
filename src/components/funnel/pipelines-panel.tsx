'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useConfirm } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePipelineAdmin } from '@/hooks/useCrm';
import type { Pipeline } from '@/lib/crm-types';
import { cn, plural } from '@/lib/utils';

function PipelineRow({
  pipeline,
  index,
  total,
  leadCount,
  stageCount,
  active,
  onSelect,
  onMove,
}: {
  pipeline: Pipeline;
  index: number;
  total: number;
  leadCount: number;
  stageCount: number;
  active: boolean;
  onSelect: () => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const { rename, remove } = usePipelineAdmin();
  const { ask: askConfirm, dialog: confirmDialog } = useConfirm();
  const [name, setName] = useState(pipeline.name);
  useEffect(() => setName(pipeline.name), [pipeline.name]);

  const saveName = () => {
    const next = name.trim();
    if (!next) return setName(pipeline.name);
    if (next !== pipeline.name) rename.mutate({ id: pipeline.id, name: next });
  };

  return (
    <li className={cn('flex flex-wrap items-center gap-2 px-3 py-2.5', active && 'bg-accent/50')}>
      <Button
        variant={active ? 'default' : 'outline'}
        size="sm"
        aria-pressed={active}
        aria-label={`Editar as etapas de ${pipeline.name}`}
        onClick={onSelect}
      >
        {active ? 'Editando' : 'Editar etapas'}
      </Button>
      <Input
        aria-label="Nome do pipeline"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="h-8 min-w-40 flex-1"
      />
      {pipeline.is_default && (
        <span
          className="flex-none rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
          title="Recebe os leads novos"
        >
          Padrão
        </span>
      )}
      <span className="w-28 flex-none text-right text-xs tabular-nums text-muted-foreground">
        {plural(stageCount, 'etapa', 'etapas')} · {plural(leadCount, 'lead', 'leads')}
      </span>
      <Button variant="ghost" size="icon" aria-label="Subir" disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp className="size-4" />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Descer" disabled={index === total - 1} onClick={() => onMove(1)}>
        <ArrowDown className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Excluir o pipeline ${pipeline.name}`}
        title={
          pipeline.is_default
            ? 'O pipeline padrão recebe os leads novos'
            : leadCount > 0
              ? 'Mova os leads para outro pipeline antes de excluir'
              : 'Excluir pipeline'
        }
        disabled={pipeline.is_default || leadCount > 0 || remove.isPending}
        onClick={async () => {
          const ok = await askConfirm({
            title: `Excluir o pipeline “${pipeline.name}”?`,
            description: `${stageCount === 1 ? 'A etapa dele será excluída' : `As ${stageCount} etapas dele serão excluídas`} junto.`,
            confirmLabel: 'Excluir',
            destructive: true,
          });
          if (ok) remove.mutate(pipeline.id);
        }}
      >
        <Trash2 className="size-4" />
      </Button>
      {confirmDialog}
    </li>
  );
}

/** Lista, cria, renomeia, ordena e exclui pipelines. Quem escolhe "Editando" define de qual pipeline as etapas abaixo são. */
export function PipelinesPanel({
  pipelines,
  activeId,
  leadCounts,
  stageCounts,
  onSelect,
}: {
  pipelines: Pipeline[];
  activeId: string | null;
  leadCounts: Map<string, number>;
  stageCounts: Map<string, number>;
  onSelect: (id: string) => void;
}) {
  const { create, reorder } = usePipelineAdmin();
  const [name, setName] = useState('');

  const move = (index: number, delta: -1 | 1) => {
    const ids = pipelines.map((p) => p.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    reorder.mutate(ids);
  };
  const add = () => {
    if (!name.trim()) return;
    create.mutate(name.trim(), { onSuccess: () => setName('') });
  };

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight">Pipelines</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Cada pipeline tem as suas etapas. Leads novos entram no pipeline padrão e você os move para os outros à mão,
          pelo painel do lead. Um pipeline novo já nasce com “Novo lead”, “Ganho” e “Perdido” para você ajustar.
        </p>
      </div>
      <ul className="divide-y divide-[var(--chat-border)] rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)]">
        {pipelines.map((p, i) => (
          <PipelineRow
            key={p.id}
            pipeline={p}
            index={i}
            total={pipelines.length}
            leadCount={leadCounts.get(p.id) ?? 0}
            stageCount={stageCounts.get(p.id) ?? 0}
            active={p.id === activeId}
            onSelect={() => onSelect(p.id)}
            onMove={(d) => move(i, d)}
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--chat-border)] p-3">
        <Input
          aria-label="Nome do novo pipeline"
          placeholder="Nome do novo pipeline…"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          className="h-8 min-w-40 flex-1"
        />
        <Button size="sm" onClick={add} disabled={!name.trim() || create.isPending}>
          <Plus /> Adicionar pipeline
        </Button>
      </div>
    </section>
  );
}

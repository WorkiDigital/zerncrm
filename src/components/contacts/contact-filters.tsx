'use client';

import { ListFilter, Search, X } from 'lucide-react';
import { selectClass } from '@/components/pipeline/lead-sections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAccounts } from '@/hooks/useAccounts';
import { activeContactFilterCount, EMPTY_CONTACT_FILTERS, type ContactFilters, type TagMode } from '@/lib/contacts';
import { NO_CAMPAIGN } from '@/lib/crm-filters';
import { memberName } from '@/lib/crm-access';
import type { Pipeline, PipelineStage, Tag, TeamMember } from '@/lib/crm-types';
import { groupStages } from '@/lib/pipelines';
import { cn } from '@/lib/utils';

export function TagDot({ color }: { color: string }) {
  return <span className="size-2.5 flex-none rounded-full" style={{ background: color }} />;
}

function TagFilter({
  tags,
  selected,
  mode,
  onChange,
}: {
  tags: Tag[];
  selected: string[];
  mode: TagMode;
  onChange: (tagIds: string[], mode: TagMode) => void;
}) {
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id], mode);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={cn('h-8 flex-none gap-1.5 font-normal', selected.length > 0 && 'border-primary')}>
          <ListFilter className="size-3.5" />
          {selected.length === 0 ? 'Etiquetas' : `Etiquetas (${selected.length})`}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        {tags.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nenhuma etiqueta criada ainda</p>
        ) : (
          <>
            <div className="mb-2 flex rounded-md border border-[var(--chat-border)] p-0.5 text-xs" role="group" aria-label="Como combinar as etiquetas">
              {(['or', 'and'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => onChange(selected, m)}
                  className={cn(
                    'flex-1 rounded px-2 py-1',
                    mode === m ? 'bg-primary/10 font-medium text-foreground' : 'text-muted-foreground hover:bg-[var(--chat-hover)]',
                  )}
                >
                  {m === 'or' ? 'Qualquer uma' : 'Todas juntas'}
                </button>
              ))}
            </div>
            <div className="max-h-56 overflow-y-auto">
              {tags.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-[var(--chat-hover)]">
                  <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggle(t.id)} className="size-4 accent-[var(--primary)]" />
                  <TagDot color={t.color} />
                  <span className="truncate">{t.name}</span>
                </label>
              ))}
            </div>
            {selected.length > 0 && (
              <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => onChange([], mode)}>
                Limpar etiquetas
              </Button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function ContactFilterBar({
  filters,
  onChange,
  team,
  tags,
  stages,
  pipelines,
  campaigns,
  showChannel,
  shown,
  total,
}: {
  filters: ContactFilters;
  onChange: (next: ContactFilters) => void;
  team: TeamMember[];
  tags: Tag[];
  stages: PipelineStage[];
  pipelines: Pipeline[];
  campaigns: string[];
  /** Só faz sentido escolher o canal para quem enxerga os dois. */
  showChannel: boolean;
  shown: number;
  total: number;
}) {
  const set = (patch: Partial<ContactFilters>) => onChange({ ...filters, ...patch });
  const dirty = activeContactFilterCount(filters) > 0 || filters.query !== '';
  const select = `${selectClass} h-8 w-auto max-w-44 flex-none`;

  // Só canal/conta com conta marcada em Configurações ("Contas acompanhadas") — sem conta
  // ativa, nem o canal nem a conta aparecem aqui. Mais de uma conta de WhatsApp (ex.:
  // "WhatsApp oficial" + "WhatsApp Business"): dá pra escolher qual delas ver, igual no inbox.
  const { accounts, selectedAccountIds } = useAccounts();
  const activeAccounts = accounts.filter((a) => selectedAccountIds.includes(a._id));
  const activePlatforms = new Set(activeAccounts.map((a) => a.platform));
  const whatsappAccounts = activeAccounts.filter((a) => a.platform === 'whatsapp');
  const accountLabel = (a: (typeof accounts)[number]) => a.displayName || a.username || a._id;

  return (
    <div className="flex flex-none items-center gap-2 overflow-x-auto border-b border-[var(--chat-border)] bg-[var(--chat-surface)] px-4 py-2">
      <div className="relative flex-none">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder="Buscar nome, telefone ou etiqueta…"
          aria-label="Buscar contato"
          className="h-8 w-64 pl-8"
        />
      </div>
      <select aria-label="Etapa" className={select} value={filters.stageId} onChange={(e) => set({ stageId: e.target.value })}>
        <option value="">Todas as etapas</option>
        {groupStages(stages, pipelines).length > 1
          ? groupStages(stages, pipelines).map(({ pipeline, stages: list }) => (
              <optgroup key={pipeline.id} label={pipeline.name}>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))
          : stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
      </select>
      <select aria-label="Responsável" className={select} value={filters.owner} onChange={(e) => set({ owner: e.target.value })}>
        <option value="all">Todos os responsáveis</option>
        <option value="none">Sem responsável</option>
        {team.map((m) => (
          <option key={m.user_id} value={m.user_id}>
            {memberName(m)}
          </option>
        ))}
      </select>
      <TagFilter tags={tags} selected={filters.tagIds} mode={filters.tagMode} onChange={(tagIds, tagMode) => set({ tagIds, tagMode })} />
      <select aria-label="Campanha" className={select} value={filters.campaign} onChange={(e) => set({ campaign: e.target.value })}>
        <option value="">Todas as campanhas</option>
        <option value={NO_CAMPAIGN}>Sem rastreio</option>
        {campaigns.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      {showChannel && (activePlatforms.has('whatsapp') || activePlatforms.has('instagram')) && (
        <select aria-label="Canal" className={select} value={filters.platform} onChange={(e) => set({ platform: e.target.value })}>
          <option value="">Todos os canais</option>
          {activePlatforms.has('whatsapp') && <option value="whatsapp">WhatsApp</option>}
          {activePlatforms.has('instagram') && <option value="instagram">Instagram</option>}
        </select>
      )}
      {showChannel && whatsappAccounts.length > 1 && (
        <select aria-label="Conta de WhatsApp" className={select} value={filters.account} onChange={(e) => set({ account: e.target.value })}>
          <option value="">WhatsApp: todas as contas</option>
          {whatsappAccounts.map((a) => (
            <option key={a._id} value={a._id}>
              {accountLabel(a)}
            </option>
          ))}
        </select>
      )}
      {dirty && (
        <>
          <span className="flex-none text-xs text-muted-foreground">
            {shown} de {total}
          </span>
          <Button variant="ghost" size="sm" className="flex-none" onClick={() => onChange(EMPTY_CONTACT_FILTERS)}>
            <X /> Limpar
          </Button>
        </>
      )}
    </div>
  );
}

'use client';

import { Search, X } from 'lucide-react';
import { selectClass } from '@/components/pipeline/lead-sections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { activeFilterCount, EMPTY_FILTERS, NO_CAMPAIGN, type LeadFilters } from '@/lib/crm-filters';
import { memberName } from '@/lib/crm-access';
import type { Tag, TeamMember } from '@/lib/crm-types';
import type { WindowFilter } from '@/lib/free-window';
import { cn } from '@/lib/utils';

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'h-8 flex-none rounded-full border px-3 text-xs transition-colors',
        on
          ? 'border-primary bg-primary/10 font-medium text-foreground'
          : 'border-[var(--chat-border)] text-muted-foreground hover:bg-[var(--chat-hover)]',
      )}
    >
      {children}
    </button>
  );
}

export function FilterBar({
  filters,
  onChange,
  team,
  tags,
  campaigns,
  shown,
  total,
}: {
  filters: LeadFilters;
  onChange: (next: LeadFilters) => void;
  team: TeamMember[];
  tags: Tag[];
  campaigns: string[];
  shown: number;
  total: number;
}) {
  const set = (patch: Partial<LeadFilters>) => onChange({ ...filters, ...patch });
  const count = activeFilterCount(filters);
  const dirty = count > 0 || filters.query !== '';
  const select = `${selectClass} h-8 w-auto max-w-44 flex-none`;

  return (
    <div className="flex flex-none items-center gap-2 overflow-x-auto border-b border-[var(--chat-border)] bg-[var(--chat-surface)] px-4 py-2">
      <div className="relative flex-none">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder="Buscar lead…"
          aria-label="Buscar lead"
          className="h-8 w-44 pl-8"
        />
      </div>
      <select aria-label="Responsável" className={select} value={filters.owner} onChange={(e) => set({ owner: e.target.value })}>
        <option value="all">Todos os responsáveis</option>
        <option value="none">Sem responsável</option>
        {team.map((m) => (
          <option key={m.user_id} value={m.user_id}>
            {memberName(m)}
          </option>
        ))}
      </select>
      <select aria-label="Etiqueta" className={select} value={filters.tagId} onChange={(e) => set({ tagId: e.target.value })}>
        <option value="">Todas as etiquetas</option>
        {tags.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <select aria-label="Campanha" className={select} value={filters.campaign} onChange={(e) => set({ campaign: e.target.value })}>
        <option value="">Todas as campanhas</option>
        <option value={NO_CAMPAIGN}>Sem rastreio</option>
        {campaigns.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <select
        aria-label="Janela grátis"
        className={select}
        value={filters.window}
        onChange={(e) => set({ window: e.target.value as WindowFilter })}
      >
        <option value="">Janela grátis: todas</option>
        <option value="open">Janela aberta</option>
        <option value="closing">Fecha em 24 h</option>
        <option value="awaiting">Responder em até 24 h</option>
      </select>
      <Toggle on={filters.waiting} onClick={() => set({ waiting: !filters.waiting })}>
        Aguardando resposta
      </Toggle>
      <Toggle on={filters.overdue} onClick={() => set({ overdue: !filters.overdue })}>
        Ação atrasada
      </Toggle>
      {dirty && (
        <>
          <span className="flex-none text-xs text-muted-foreground">
            {shown} de {total}
          </span>
          <Button variant="ghost" size="sm" className="flex-none" onClick={() => onChange(EMPTY_FILTERS)}>
            <X /> Limpar
          </Button>
        </>
      )}
    </div>
  );
}

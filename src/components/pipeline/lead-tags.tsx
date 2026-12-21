'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Section } from '@/components/pipeline/lead-sections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTagActions, useTags, useTagsByLead } from '@/hooks/useCrm';
import type { Lead, Tag } from '@/lib/crm-types';
import { cn } from '@/lib/utils';

export function TagChip({
  tag,
  onRemove,
  className,
}: {
  tag: Tag;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--chat-border)] bg-[var(--chat-surface)] px-2 py-0.5 text-xs',
        className,
      )}
    >
      <span className="size-2 flex-none rounded-full" style={{ background: tag.color }} />
      <span className="truncate">{tag.name}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remover etiqueta ${tag.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="-mr-0.5 flex-none rounded-full text-muted-foreground hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

function TagPicker({ leadId, selected }: { leadId: string; selected: Tag[] }) {
  const { data: tags = [] } = useTags();
  const { create, toggle } = useTagActions();
  const [text, setText] = useState('');
  const needle = text.trim().toLowerCase();
  const chosen = new Set(selected.map((t) => t.id));
  const visible = tags.filter((t) => t.name.toLowerCase().includes(needle));
  const exact = tags.some((t) => t.name.toLowerCase() === needle);

  const createAndApply = async () => {
    const tag = await create.mutateAsync({ name: text });
    toggle.mutate({ leadId, tagId: tag.id, on: true });
    setText('');
  };

  return (
    <div className="space-y-2">
      <Input
        aria-label="Buscar ou criar etiqueta"
        autoFocus
        value={text}
        maxLength={30}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && needle && !exact) void createAndApply();
        }}
        placeholder="Buscar ou criar etiqueta…"
        className="h-8"
      />
      <ul className="max-h-52 space-y-0.5 overflow-y-auto">
        {visible.map((t) => (
          <li key={t.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[var(--chat-hover)]">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={chosen.has(t.id)}
                onChange={(e) => toggle.mutate({ leadId, tagId: t.id, on: e.target.checked })}
              />
              <span className="size-2.5 rounded-full" style={{ background: t.color }} />
              <span className="truncate">{t.name}</span>
            </label>
          </li>
        ))}
        {visible.length === 0 && !needle && (
          <li className="px-2 py-1.5 text-xs text-muted-foreground">Nenhuma etiqueta ainda. Digite um nome para criar.</li>
        )}
      </ul>
      {needle && !exact && (
        <Button size="sm" variant="secondary" className="w-full" disabled={create.isPending} onClick={() => void createAndApply()}>
          <Plus /> Criar “{text.trim()}”
        </Button>
      )}
    </div>
  );
}

/** Tags of one lead: chips to remove and a picker to add or create. */
export function TagsSection({ lead }: { lead: Lead }) {
  const byLead = useTagsByLead();
  const { toggle } = useTagActions();
  const mine = byLead.get(lead.id) ?? [];

  return (
    <Section title="Etiquetas">
      <div className="flex flex-wrap items-center gap-1.5">
        {mine.map((t) => (
          <TagChip key={t.id} tag={t} onRemove={() => toggle.mutate({ leadId: lead.id, tagId: t.id, on: false })} />
        ))}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-6 gap-1 rounded-full px-2 text-xs">
              <Plus className="size-3" /> Etiqueta
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64">
            <TagPicker leadId={lead.id} selected={mine} />
          </PopoverContent>
        </Popover>
      </div>
    </Section>
  );
}

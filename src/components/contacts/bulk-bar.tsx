'use client';

import { Tag as TagIcon, UserRound, X } from 'lucide-react';
import { TagDot } from '@/components/contacts/contact-filters';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useBulkLeadActions } from '@/hooks/useCrm';
import { memberName } from '@/lib/crm-access';
import type { Tag, TeamMember } from '@/lib/crm-types';
import { toast } from 'sonner';

/** Barra que aparece quando há contatos marcados: etiqueta e responsável de uma vez. */
export function BulkBar({
  ids,
  totalFiltered,
  onSelectAllFiltered,
  onClear,
  tags,
  team,
}: {
  ids: string[];
  totalFiltered: number;
  onSelectAllFiltered: () => void;
  onClear: () => void;
  tags: Tag[];
  team: TeamMember[];
}) {
  const { tag, owner } = useBulkLeadActions();
  const busy = tag.isPending || owner.isPending;
  const n = ids.length;
  const plural = n === 1 ? '1 contato' : `${n} contatos`;

  const applyTag = (t: Tag, on: boolean) =>
    tag.mutate(
      { leadIds: ids, tagId: t.id, on },
      { onSuccess: () => toast.success(on ? `Etiqueta "${t.name}" adicionada a ${plural}` : `Etiqueta "${t.name}" removida de ${plural}`) },
    );
  const applyOwner = (ownerId: string | null, label: string) =>
    owner.mutate(
      { leadIds: ids, ownerId },
      { onSuccess: () => toast.success(ownerId ? `${plural} agora com ${label}` : `${plural} sem responsável`) },
    );

  return (
    <div className="flex flex-none flex-wrap items-center gap-2 border-b border-[var(--chat-border)] bg-primary/5 px-4 py-2 text-sm">
      <span className="font-medium">{n === 1 ? '1 selecionado' : `${n} selecionados`}</span>
      {n < totalFiltered && (
        <Button variant="link" size="sm" className="h-auto p-0" onClick={onSelectAllFiltered}>
          Selecionar os {totalFiltered} da busca
        </Button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" disabled={busy || tags.length === 0}>
              <TagIcon /> Etiqueta
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Adicionar etiqueta</DropdownMenuLabel>
            {tags.map((t) => (
              <DropdownMenuItem key={`add-${t.id}`} onSelect={() => applyTag(t, true)}>
                <TagDot color={t.color} /> {t.name}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Remover etiqueta</DropdownMenuLabel>
            {tags.map((t) => (
              <DropdownMenuItem key={`rm-${t.id}`} onSelect={() => applyTag(t, false)}>
                <TagDot color={t.color} /> {t.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" disabled={busy}>
              <UserRound /> Responsável
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Passar para</DropdownMenuLabel>
            {team.map((m) => (
              <DropdownMenuItem key={m.user_id} onSelect={() => applyOwner(m.user_id, memberName(m))}>
                {memberName(m)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => applyOwner(null, '')}>Sem responsável</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="sm" onClick={onClear} disabled={busy}>
          <X /> Limpar seleção
        </Button>
      </div>
    </div>
  );
}

'use client';

import { CalendarClock, FileText, Megaphone, Phone } from 'lucide-react';
import {
  daysSince,
  dueState,
  formatBRL,
  formatDueLabel,
  stageAgeLabel,
  staleLevel,
  timeAgoPt,
} from '@/lib/crm-format';
import type { Lead, StageKind, Tag } from '@/lib/crm-types';
import { isFormCard } from '@/lib/form-leads';
import { formatPhonePretty } from '@/lib/format';
import { pickFormHighlights } from '@/lib/lead-form';
import { FreeWindowBadge } from '@/components/pipeline/free-window-badge';
import { LeadAvatar } from '@/components/pipeline/lead-avatar';
import { RadarBadge } from '@/components/pipeline/radar-badge';
import { TagChip } from '@/components/pipeline/lead-tags';
import { cn } from '@/lib/utils';

export function LeadCard({
  lead,
  stageKind,
  ownerName,
  tags = [],
  dragging,
  canDrag = true,
  showValue = true,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  lead: Lead;
  stageKind: StageKind;
  ownerName?: string;
  tags?: Tag[];
  dragging: boolean;
  /** Sem permissão de mover, o cartão não arrasta. */
  canDrag?: boolean;
  /** Sem permissão de ver valores, o R$ some do cartão. */
  showValue?: boolean;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const h = pickFormHighlights(lead.form_answers);
  const subtitle = [h.formation, h.city].filter(Boolean).join(' · ');
  const open = stageKind === 'open';
  const formOnly = isFormCard(lead.conversation_id);
  const days = daysSince(lead.stage_changed_at);
  const stale = open ? staleLevel(days) : null;
  const actionState = open ? dueState(lead.next_action_at) : null;

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={canDrag}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', lead.id);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'cursor-pointer space-y-1.5 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3 text-left shadow-xs outline-none transition hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/50',
        dragging && 'opacity-40',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <LeadAvatar lead={lead} className="size-7" />
          <p className="truncate text-sm font-medium">{lead.name || formatPhonePretty(lead.phone ?? '') || 'Sem nome'}</p>
        </div>
        <span className="flex-none text-xs text-muted-foreground">{timeAgoPt(lead.last_message_at ?? (formOnly ? lead.created_at : null))}</span>
      </div>
      {lead.phone && (
        <p className="truncate text-xs text-muted-foreground">{formatPhonePretty(lead.phone)}</p>
      )}
      {subtitle && <p className="truncate text-xs">{subtitle}</p>}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.slice(0, 3).map((t) => (
            <TagChip key={t.id} tag={t} />
          ))}
          {tags.length > 3 && (
            <span className="rounded-full px-1.5 py-0.5 text-xs text-muted-foreground">+{tags.length - 3}</span>
          )}
        </div>
      )}
      {h.revenue && (
        <p className="truncate text-xs text-muted-foreground">Faturamento: {h.revenue}</p>
      )}
      {lead.source.campaignName && (
        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <Megaphone className="size-3 flex-none" />
          <span className="truncate">{lead.source.campaignName}</span>
        </p>
      )}
      {formOnly && (
        <p
          title="O lead preencheu o formulário e ainda não escreveu no WhatsApp."
          className="flex items-center gap-1 truncate text-xs text-muted-foreground"
        >
          <FileText className="size-3 flex-none" />
          <span className="truncate">Só formulário · sem conversa</span>
        </p>
      )}
      {open && (
        <div className="flex flex-wrap gap-1">
          <RadarBadge lead={lead} />
          <FreeWindowBadge lead={lead} />
        </div>
      )}
      {showValue && lead.deal_value !== null && (
        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {formatBRL(lead.deal_value)}
        </p>
      )}
      {open && lead.call_at && (
        <p className="flex items-center gap-1 truncate text-xs">
          <Phone className="size-3 flex-none text-muted-foreground" />
          <span className={cn(dueState(lead.call_at) === 'overdue' && 'text-destructive')}>
            Call {formatDueLabel(lead.call_at)}
          </span>
        </p>
      )}
      {open && lead.next_action && (
        <p
          className={cn(
            'flex items-center gap-1 truncate text-xs',
            actionState === 'overdue' && 'text-destructive',
            actionState === 'today' && 'text-amber-600 dark:text-amber-400',
            (actionState === 'later' || actionState === null) && 'text-muted-foreground',
          )}
          title={lead.next_action}
        >
          <CalendarClock className="size-3 flex-none" />
          <span className="truncate">
            {lead.next_action}
            {lead.next_action_at ? ` · ${formatDueLabel(lead.next_action_at)}` : ''}
          </span>
        </p>
      )}
      {!open && lead.closed_reason && (
        <p className="truncate text-xs text-muted-foreground" title={lead.closed_reason}>
          Motivo: {lead.closed_reason}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        {ownerName ? <p className="truncate text-xs text-muted-foreground">{ownerName}</p> : <span />}
        {open && (
          <span
            className={cn(
              'flex-none text-[11px] text-muted-foreground',
              stale === 'amber' && 'font-medium text-amber-600 dark:text-amber-400',
              stale === 'red' && 'font-medium text-destructive',
            )}
            title="Tempo na etapa"
          >
            {days <= 0 ? 'na etapa hoje' : `${stageAgeLabel(days)} na etapa`}
          </span>
        )}
      </div>
    </div>
  );
}

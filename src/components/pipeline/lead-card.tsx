'use client';

import { Megaphone } from 'lucide-react';
import { timeAgoPt } from '@/lib/crm-format';
import type { Lead } from '@/lib/crm-types';
import { formatPhonePretty } from '@/lib/format';
import { pickFormHighlights } from '@/lib/lead-form';
import { cn } from '@/lib/utils';

export function LeadCard({
  lead,
  ownerName,
  dragging,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  lead: Lead;
  ownerName?: string;
  dragging: boolean;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const h = pickFormHighlights(lead.form_answers);
  const subtitle = [h.formation, h.city].filter(Boolean).join(' · ');

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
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
        <p className="truncate text-sm font-medium">{lead.name || formatPhonePretty(lead.phone ?? '') || 'Sem nome'}</p>
        <span className="flex-none text-xs text-muted-foreground">{timeAgoPt(lead.last_message_at)}</span>
      </div>
      {lead.phone && (
        <p className="truncate text-xs text-muted-foreground">{formatPhonePretty(lead.phone)}</p>
      )}
      {subtitle && <p className="truncate text-xs">{subtitle}</p>}
      {h.revenue && (
        <p className="truncate text-xs text-muted-foreground">Faturamento: {h.revenue}</p>
      )}
      {lead.source.campaignName && (
        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <Megaphone className="size-3 flex-none" />
          <span className="truncate">{lead.source.campaignName}</span>
        </p>
      )}
      {ownerName && <p className="truncate text-xs text-primary">{ownerName}</p>}
    </div>
  );
}

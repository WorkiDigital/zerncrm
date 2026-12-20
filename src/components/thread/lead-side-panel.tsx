'use client';

import { useState } from 'react';
import Link from 'next/link';
import { KanbanSquare, RefreshCw, UserRound } from 'lucide-react';
import { LeadPanel } from '@/components/pipeline/lead-panel';
import {
  DealSection,
  FormAnswersSection,
  NotesSection,
  OriginSection,
  StageOwnerFields,
} from '@/components/pipeline/lead-sections';
import { LeadAvatar } from '@/components/pipeline/lead-avatar';
import { TagsSection } from '@/components/pipeline/lead-tags';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLeads, useLeadSync, useStages } from '@/hooks/useCrm';
import { useStageMove } from '@/hooks/useStageMove';
import type { Lead, PipelineStage } from '@/lib/crm-types';
import { formatPhonePretty } from '@/lib/format';
import type { Selection } from '@/lib/types';

function useConversationLead(selected: Selection | null) {
  const leads = useLeads();
  const lead = selected
    ? (leads.data?.find(
        (l) => l.account_id === selected.accountId && l.conversation_id === selected.conversationId,
      ) ?? null)
    : null;
  return { lead, isLoading: leads.isLoading };
}

/** Botão do cabeçalho da conversa (telas médias e pequenas) que abre a ficha do lead. */
export function LeadPanelButton({ selected }: { selected: Selection | null }) {
  const stages = useStages();
  const { lead } = useConversationLead(selected);
  const [open, setOpen] = useState(false);
  if (!lead) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground xl:hidden"
        onClick={() => setOpen(true)}
        title="Ficha do lead"
        aria-label="Ficha do lead"
      >
        <UserRound className="size-4" />
      </Button>
      <LeadPanel
        lead={open ? lead : null}
        stages={stages.data ?? []}
        onClose={() => setOpen(false)}
        hideConversationLink
      />
    </>
  );
}

/** Coluna ao lado da conversa (telas grandes) com a ficha do lead e as notas. */
export function LeadSidePanel({ selected }: { selected: Selection | null }) {
  // Mantém os leads em dia mesmo quando a pessoa fica só na tela de conversas.
  const { sync, syncing } = useLeadSync();
  const stages = useStages();
  const { lead, isLoading } = useConversationLead(selected);

  if (!selected) return null;

  return (
    <aside
      aria-label="Ficha do lead"
      className="side hidden w-80 flex-none flex-col overflow-y-auto border-l border-[var(--chat-border)] bg-[var(--chat-surface)] xl:flex"
    >
      {isLoading || stages.isLoading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !lead ? (
        <div className="space-y-3 p-4 text-sm">
          <p className="font-medium">Esta conversa ainda não é um lead</p>
          <p className="text-muted-foreground">
            Ela entra no pipeline na próxima sincronização, em até 1 minuto.
          </p>
          <Button size="sm" variant="outline" disabled={syncing} onClick={() => void sync()}>
            <RefreshCw className={syncing ? 'animate-spin' : undefined} /> Sincronizar agora
          </Button>
        </div>
      ) : (
        <SideBody key={lead.id} lead={lead} stages={stages.data ?? []} />
      )}
    </aside>
  );
}

function SideBody({ lead, stages }: { lead: Lead; stages: PipelineStage[] }) {
  const { requestMove, dialog } = useStageMove(stages);
  const stage = stages.find((s) => s.id === lead.stage_id);

  return (
    <div className="space-y-5 p-4">
      <header className="space-y-0.5">
        <LeadAvatar lead={lead} className="mb-2 size-14" />
        <h2 className="truncate text-base font-semibold">{lead.name || 'Sem nome'}</h2>
        <p className="text-sm text-muted-foreground">
          {lead.phone ? formatPhonePretty(lead.phone) : 'Sem telefone'}
        </p>
        <Link
          href="/pipeline"
          className="inline-flex items-center gap-1 pt-1 text-xs text-primary hover:underline"
        >
          <KanbanSquare className="size-3.5" /> Ver no pipeline
        </Link>
      </header>
      <StageOwnerFields lead={lead} stages={stages} onMoveStage={requestMove} />
      <TagsSection lead={lead} />
      <DealSection lead={lead} stage={stage} />
      <FormAnswersSection lead={lead} />
      <OriginSection lead={lead} />
      <NotesSection lead={lead} />
      {dialog}
    </div>
  );
}

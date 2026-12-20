'use client';

import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { FreeWindowSection } from '@/components/pipeline/free-window-badge';
import {
  DealSection,
  FormAnswersSection,
  HistorySection,
  NotesSection,
  OriginSection,
  StageOwnerFields,
} from '@/components/pipeline/lead-sections';
import { LeadAvatar } from '@/components/pipeline/lead-avatar';
import { TagsSection } from '@/components/pipeline/lead-tags';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useStageMove } from '@/hooks/useStageMove';
import type { Lead, PipelineStage } from '@/lib/crm-types';
import { formatPhonePretty } from '@/lib/format';

export function LeadPanel({
  lead,
  stages,
  onClose,
  hideConversationLink,
}: {
  lead: Lead | null;
  stages: PipelineStage[];
  onClose: () => void;
  /** Quando o painel já abre dentro da conversa, o atalho "Abrir conversa" não faz sentido. */
  hideConversationLink?: boolean;
}) {
  return (
    <Dialog open={lead !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {lead && (
          <PanelBody
            key={lead.id}
            lead={lead}
            stages={stages}
            hideConversationLink={hideConversationLink}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PanelBody({
  lead,
  stages,
  hideConversationLink,
}: {
  lead: Lead;
  stages: PipelineStage[];
  hideConversationLink?: boolean;
}) {
  const { requestMove, dialog } = useStageMove(stages);
  const stage = stages.find((s) => s.id === lead.stage_id);

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-3">
          <LeadAvatar lead={lead} className="size-12" />
          <div className="min-w-0">
            <DialogTitle>{lead.name || 'Sem nome'}</DialogTitle>
            <DialogDescription>{lead.phone ? formatPhonePretty(lead.phone) : 'Sem telefone'}</DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <div className="space-y-5">
        <StageOwnerFields lead={lead} stages={stages} onMoveStage={requestMove} />

        {!hideConversationLink && (
          <Button asChild variant="outline" size="sm">
            <Link href={`/?conversation=${encodeURIComponent(`${lead.account_id}:${lead.conversation_id}`)}`}>
              <MessageCircle /> Abrir conversa
            </Link>
          </Button>
        )}

        {stage?.kind === 'open' && <FreeWindowSection lead={lead} />}
        <TagsSection lead={lead} />
        <DealSection lead={lead} stage={stage} />
        <FormAnswersSection lead={lead} />
        <OriginSection lead={lead} />
        <NotesSection lead={lead} />
        <HistorySection lead={lead} stages={stages} />
      </div>
      {dialog}
    </>
  );
}

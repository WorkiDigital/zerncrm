'use client';

import { useState } from 'react';
import { CloseLeadDialog } from '@/components/pipeline/close-lead-dialog';
import { useUpdateLead } from '@/hooks/useCrm';
import type { Lead, PipelineStage } from '@/lib/crm-types';

/**
 * Move um lead de etapa. Etapas "em andamento" movem direto; ganho e perda
 * abrem antes a janela de motivo (e valor). Renderize `dialog` na tela.
 */
export function useStageMove(stages: PipelineStage[]) {
  const update = useUpdateLead();
  const [pending, setPending] = useState<{ lead: Lead; stage: PipelineStage } | null>(null);

  function requestMove(lead: Lead, stageId: string) {
    if (lead.stage_id === stageId) return;
    const stage = stages.find((s) => s.id === stageId);
    if (!stage) return;
    if (stage.kind === 'open') {
      update.mutate({ id: lead.id, patch: { stage_id: stageId } });
    } else {
      setPending({ lead, stage });
    }
  }

  const dialog = (
    <CloseLeadDialog
      lead={pending?.lead ?? null}
      stage={pending?.stage ?? null}
      onCancel={() => setPending(null)}
      onConfirm={({ reason, value }) => {
        if (!pending) return;
        update.mutate({
          id: pending.lead.id,
          patch: {
            stage_id: pending.stage.id,
            closed_reason: reason,
            ...(value !== undefined ? { deal_value: value } : {}),
          },
        });
        setPending(null);
      }}
    />
  );

  return { requestMove, dialog };
}

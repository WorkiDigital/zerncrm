'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatBRL, parseBRL } from '@/lib/crm-format';
import type { Lead, PipelineStage } from '@/lib/crm-types';
import { LOST_REASONS, OTHER_REASON, WON_REASONS } from '@/lib/crm-reasons';

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30';

export interface CloseResult {
  reason: string;
  /** Só ao ganhar. `undefined` = não mexer no valor. */
  value?: number | null;
}

/** Pergunta o motivo (e o valor, ao matricular) antes de mover o lead para ganho/perda. */
export function CloseLeadDialog({
  lead,
  stage,
  onCancel,
  onConfirm,
}: {
  lead: Lead | null;
  stage: PipelineStage | null;
  onCancel: () => void;
  onConfirm: (result: CloseResult) => void;
}) {
  return (
    <Dialog open={lead !== null && stage !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        {lead && stage && (
          <CloseForm key={`${lead.id}:${stage.id}`} lead={lead} stage={stage} onCancel={onCancel} onConfirm={onConfirm} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CloseForm({
  lead,
  stage,
  onCancel,
  onConfirm,
}: {
  lead: Lead;
  stage: PipelineStage;
  onCancel: () => void;
  onConfirm: (result: CloseResult) => void;
}) {
  const won = stage.kind === 'won';
  const reasons: readonly string[] = won ? WON_REASONS : LOST_REASONS;
  const [choice, setChoice] = useState('');
  const [other, setOther] = useState('');
  const [valueText, setValueText] = useState(
    lead.deal_value !== null ? formatBRL(lead.deal_value) : '',
  );

  const reason = choice === OTHER_REASON ? other.trim() : choice;
  const parsed = parseBRL(valueText);
  const valueInvalid = won && Number.isNaN(parsed);
  const canSave = reason.length > 0 && !valueInvalid;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSave) return;
        onConfirm(won ? { reason, value: parsed } : { reason });
      }}
    >
      <DialogHeader>
        <DialogTitle>{won ? 'Marcar como matriculado' : 'Marcar como perdido'}</DialogTitle>
        <DialogDescription>
          {lead.name || 'Este lead'} vai para a etapa “{stage.name}”.
        </DialogDescription>
      </DialogHeader>

      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">{won ? 'O que fechou?' : 'Motivo da perda'}</span>
        <select
          className={selectClass}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          autoFocus
        >
          <option value="">Selecione…</option>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
          <option value={OTHER_REASON}>{OTHER_REASON}</option>
        </select>
      </label>

      {choice === OTHER_REASON && (
        <Input
          aria-label="Motivo"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder="Descreva o motivo…"
          maxLength={120}
        />
      )}

      {won && (
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Valor da matrícula (opcional)</span>
          <Input
            value={valueText}
            onChange={(e) => setValueText(e.target.value)}
            placeholder="R$ 0,00"
            inputMode="decimal"
            aria-invalid={valueInvalid}
          />
          {valueInvalid && <span className="text-xs text-destructive">Valor inválido.</span>}
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!canSave}>
          Confirmar
        </Button>
      </DialogFooter>
    </form>
  );
}

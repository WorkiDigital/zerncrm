'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, ExternalLink, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  useAddNote,
  useDeleteNote,
  useLeadEvents,
  useLeadNotes,
  useMe,
  useTeam,
  useUpdateLead,
} from '@/hooks/useCrm';
import {
  daysSince,
  dueState,
  formatBRL,
  formatDateTimePt,
  formatDueLabel,
  fromLocalInput,
  parseBRL,
  stageAgeLabel,
  staleLevel,
  toLocalInput,
} from '@/lib/crm-format';
import type { Lead, PipelineStage } from '@/lib/crm-types';
import { cn } from '@/lib/utils';

export const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30';

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

export const dueClass: Record<'overdue' | 'today' | 'later', string> = {
  overdue: 'text-destructive',
  today: 'text-amber-600 dark:text-amber-400',
  later: 'text-muted-foreground',
};

/** Etapa e responsável, mais há quanto tempo o lead está na etapa. */
export function StageOwnerFields({
  lead,
  stages,
  onMoveStage,
}: {
  lead: Lead;
  stages: PipelineStage[];
  onMoveStage: (lead: Lead, stageId: string) => void;
}) {
  const update = useUpdateLead();
  const { data: team = [] } = useTeam();
  const approvedTeam = team.filter((m) => m.approved);
  const stage = stages.find((s) => s.id === lead.stage_id);
  const days = daysSince(lead.stage_changed_at);
  const stale = stage?.kind === 'open' ? staleLevel(days) : null;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 [.side_&]:grid-cols-1">
        <label className="space-y-1.5 text-sm">
          <span className="text-muted-foreground">Etapa</span>
          <select
            className={selectClass}
            value={lead.stage_id}
            onChange={(e) => onMoveStage(lead, e.target.value)}
          >
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-muted-foreground">Responsável</span>
          <select
            className={selectClass}
            value={lead.owner_id ?? ''}
            onChange={(e) =>
              update.mutate({ id: lead.id, patch: { owner_id: e.target.value || null } })
            }
          >
            <option value="">Sem responsável</option>
            {approvedTeam.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.email}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p
        className={cn(
          'text-xs text-muted-foreground',
          stale === 'amber' && 'text-amber-600 dark:text-amber-400',
          stale === 'red' && 'text-destructive',
        )}
      >
        Na etapa “{stage?.name ?? '—'}” {days <= 0 ? 'desde hoje' : `há ${stageAgeLabel(days)}`}
        {stale ? ' · hora de dar um retorno' : ''}
      </p>
      {stage?.kind !== 'open' && lead.closed_reason && (
        <p className="text-xs">
          <span className="text-muted-foreground">Motivo:</span> {lead.closed_reason}
        </p>
      )}
    </div>
  );
}

function sameInstant(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return new Date(a).getTime() === new Date(b).getTime();
}

/** Valor do negócio, data da call e próxima ação (com prazo). */
export function DealSection({ lead, stage }: { lead: Lead; stage?: PipelineStage }) {
  const update = useUpdateLead();
  const open = !stage || stage.kind === 'open';

  const [value, setValue] = useState(lead.deal_value !== null ? formatBRL(lead.deal_value) : '');
  const [callAt, setCallAt] = useState(toLocalInput(lead.call_at));
  const [action, setAction] = useState(lead.next_action ?? '');
  const [actionAt, setActionAt] = useState(toLocalInput(lead.next_action_at));

  useEffect(() => setValue(lead.deal_value !== null ? formatBRL(lead.deal_value) : ''), [lead.deal_value]);
  useEffect(() => setCallAt(toLocalInput(lead.call_at)), [lead.call_at]);
  useEffect(() => setAction(lead.next_action ?? ''), [lead.next_action]);
  useEffect(() => setActionAt(toLocalInput(lead.next_action_at)), [lead.next_action_at]);

  function commitValue() {
    const parsed = parseBRL(value);
    if (Number.isNaN(parsed)) {
      toast.error('Valor inválido. Use por exemplo 1.500,00');
      setValue(lead.deal_value !== null ? formatBRL(lead.deal_value) : '');
      return;
    }
    if (parsed === lead.deal_value) return;
    update.mutate({ id: lead.id, patch: { deal_value: parsed } });
  }

  function commitCall() {
    const iso = fromLocalInput(callAt);
    if (sameInstant(iso, lead.call_at)) return;
    update.mutate({ id: lead.id, patch: { call_at: iso } });
  }

  const actionIso = fromLocalInput(actionAt);
  const actionChanged =
    action.trim() !== (lead.next_action ?? '') || !sameInstant(actionIso, lead.next_action_at);
  const state = dueState(lead.next_action_at);

  return (
    <Section title="Negócio">
      <div className="space-y-3">
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Valor da matrícula</span>
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commitValue}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="R$ 0,00"
            inputMode="decimal"
          />
        </label>

        {open && (
          <>
            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">Data e hora da call</span>
              <Input
                type="datetime-local"
                value={callAt}
                onChange={(e) => setCallAt(e.target.value)}
                onBlur={commitCall}
              />
            </label>

            <div className="space-y-1.5 text-sm">
              <span className="text-muted-foreground">Próxima ação</span>
              <Input
                value={action}
                onChange={(e) => setAction(e.target.value)}
                placeholder="Ex.: confirmar a call por WhatsApp"
                maxLength={160}
              />
              <Input
                type="datetime-local"
                value={actionAt}
                onChange={(e) => setActionAt(e.target.value)}
                aria-label="Prazo da próxima ação"
              />
              {lead.next_action && lead.next_action_at && !actionChanged && state && (
                <p className={cn('flex items-center gap-1 text-xs', dueClass[state])}>
                  <CalendarClock className="size-3.5" />
                  {state === 'overdue' ? 'Atrasada · ' : ''}
                  {formatDueLabel(lead.next_action_at)}
                </p>
              )}
              <div className="flex gap-2 pt-0.5">
                <Button
                  size="sm"
                  disabled={!actionChanged || !action.trim() || update.isPending}
                  onClick={() =>
                    update.mutate({
                      id: lead.id,
                      patch: { next_action: action.trim(), next_action_at: actionIso },
                    })
                  }
                >
                  Salvar ação
                </Button>
                {lead.next_action && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={update.isPending}
                    onClick={() =>
                      update.mutate({
                        id: lead.id,
                        patch: { next_action: null, next_action_at: null },
                      })
                    }
                  >
                    Concluir
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Section>
  );
}

export function FormAnswersSection({ lead }: { lead: Lead }) {
  const answers = Object.entries(lead.form_answers ?? {});
  if (answers.length === 0) return null;
  return (
    <Section title="Respostas do formulário">
      <dl className="space-y-2 rounded-lg border border-[var(--chat-border)] p-3 text-sm">
        {answers.map(([q, a]) => (
          <div key={q}>
            <dt className="text-xs text-muted-foreground">{q}</dt>
            <dd>{a}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function OriginSection({ lead }: { lead: Lead }) {
  const src = lead.source;
  if (!(src.campaignName || src.adName || src.sourceUrl)) return null;
  return (
    <Section title="Origem">
      <ul className="space-y-1 text-sm">
        {src.campaignName && <li>Campanha: {src.campaignName}</li>}
        {src.adSetName && <li>Conjunto: {src.adSetName}</li>}
        {src.adName && <li>Anúncio: {src.adName}</li>}
        {src.sourceUrl && (
          <li>
            <a
              href={src.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              Ver publicação <ExternalLink className="size-3" />
            </a>
          </li>
        )}
      </ul>
    </Section>
  );
}

export function NotesSection({ lead }: { lead: Lead }) {
  const { data: team = [] } = useTeam();
  const { data: me } = useMe();
  const notes = useLeadNotes(lead.id);
  const addNote = useAddNote(lead.id);
  const deleteNote = useDeleteNote(lead.id);
  const [draft, setDraft] = useState('');
  const memberEmail = (id: string | null) => team.find((m) => m.user_id === id)?.email ?? 'Alguém da equipe';

  return (
    <Section title="Notas">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          addNote.mutate(draft, { onSuccess: () => setDraft('') });
        }}
      >
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Escreva uma nota sobre este lead"
          rows={3}
        />
        <Button type="submit" size="sm" disabled={!draft.trim() || addNote.isPending}>
          Salvar nota
        </Button>
      </form>
      {notes.isLoading ? (
        <Skeleton className="h-12 w-full" />
      ) : (
        <ul className="space-y-2">
          {(notes.data ?? []).map((n) => (
            <li key={n.id} className="rounded-lg bg-[var(--chat-bubble-incoming)] p-3 text-sm">
              <p className="whitespace-pre-wrap">{n.body}</p>
              <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {memberEmail(n.author_id)} · {formatDateTimePt(n.created_at)}
                </span>
                {(n.author_id === me?.user_id || me?.role === 'admin') && (
                  <button
                    type="button"
                    aria-label="Apagar nota"
                    className="hover:text-destructive"
                    onClick={() => deleteNote.mutate(n.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
          {notes.data?.length === 0 && (
            <li className="text-sm text-muted-foreground">Nenhuma nota ainda.</li>
          )}
        </ul>
      )}
    </Section>
  );
}

export function HistorySection({ lead, stages }: { lead: Lead; stages: PipelineStage[] }) {
  const { data: team = [] } = useTeam();
  const events = useLeadEvents(lead.id);
  const stageName = (id: string | null) => stages.find((s) => s.id === id)?.name ?? '—';
  const memberEmail = (id: string | null) => team.find((m) => m.user_id === id)?.email ?? 'Alguém da equipe';

  return (
    <Section title="Histórico">
      <ul className="space-y-1 text-sm text-muted-foreground">
        {(events.data ?? []).map((ev) => {
          const who = memberEmail(ev.user_id);
          const when = formatDateTimePt(ev.created_at);
          if (ev.kind === 'next_action') {
            return (
              <li key={ev.id}>
                {when} · Próxima ação: {ev.reason} · {who}
              </li>
            );
          }
          if (ev.kind === 'next_action_done') {
            return (
              <li key={ev.id}>
                {when} · Ação concluída: {ev.reason} · {who}
              </li>
            );
          }
          return (
            <li key={ev.id}>
              {when} · {stageName(ev.from_stage_id)} → {stageName(ev.to_stage_id)}
              {ev.reason ? ` · ${ev.reason}` : ''}
              {ev.value !== null && ev.value !== undefined ? ` · ${formatBRL(ev.value)}` : ''} · {who}
            </li>
          );
        })}
        <li>{formatDateTimePt(lead.created_at)} · Lead criado</li>
      </ul>
    </Section>
  );
}

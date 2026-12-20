'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, MessageCircle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { formatDateTimePt } from '@/lib/crm-format';
import type { Lead, PipelineStage } from '@/lib/crm-types';
import { formatPhonePretty } from '@/lib/format';

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

export function LeadPanel({
  lead,
  stages,
  onClose,
}: {
  lead: Lead | null;
  stages: PipelineStage[];
  onClose: () => void;
}) {
  return (
    <Dialog open={lead !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {lead && <PanelBody key={lead.id} lead={lead} stages={stages} />}
      </DialogContent>
    </Dialog>
  );
}

function PanelBody({ lead, stages }: { lead: Lead; stages: PipelineStage[] }) {
  const update = useUpdateLead();
  const { data: team = [] } = useTeam();
  const { data: me } = useMe();
  const notes = useLeadNotes(lead.id);
  const events = useLeadEvents(lead.id);
  const addNote = useAddNote(lead.id);
  const deleteNote = useDeleteNote(lead.id);
  const [draft, setDraft] = useState('');

  const stageName = (id: string | null) => stages.find((s) => s.id === id)?.name ?? '—';
  const memberEmail = (id: string | null) => team.find((m) => m.user_id === id)?.email ?? 'Alguém da equipe';
  const approvedTeam = team.filter((m) => m.approved);
  const answers = Object.entries(lead.form_answers ?? {});
  const src = lead.source;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{lead.name || 'Sem nome'}</DialogTitle>
        <DialogDescription>{lead.phone ? formatPhonePretty(lead.phone) : 'Sem telefone'}</DialogDescription>
      </DialogHeader>

      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="text-muted-foreground">Etapa</span>
            <select
              className={selectClass}
              value={lead.stage_id}
              onChange={(e) => update.mutate({ id: lead.id, patch: { stage_id: e.target.value } })}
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

        <Button asChild variant="outline" size="sm">
          <Link href={`/?conversation=${encodeURIComponent(`${lead.account_id}:${lead.conversation_id}`)}`}>
            <MessageCircle /> Abrir conversa
          </Link>
        </Button>

        {answers.length > 0 && (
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
        )}

        {(src.campaignName || src.adName || src.sourceUrl) && (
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
        )}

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

        <Section title="Histórico">
          <ul className="space-y-1 text-sm text-muted-foreground">
            {(events.data ?? []).map((ev) => (
              <li key={ev.id}>
                {formatDateTimePt(ev.created_at)} · {stageName(ev.from_stage_id)} →{' '}
                {stageName(ev.to_stage_id)} · {memberEmail(ev.user_id)}
              </li>
            ))}
            <li>{formatDateTimePt(lead.created_at)} · Lead criado</li>
          </ul>
        </Section>
      </div>
    </>
  );
}

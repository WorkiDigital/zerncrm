'use client';

import { useState } from 'react';
import { Plus, Trash2, Zap, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/confirm-dialog';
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
import { Skeleton } from '@/components/ui/skeleton';
import { useAutomationActions, useAutomations, usePipelines, useStages, useTags, useTeam } from '@/hooks/useCrm';
import { useMetaForms } from '@/hooks/useMeta';
import {
  ORIGIN_HINT,
  ORIGIN_LABEL,
  ORIGINS,
  automationHasAction,
  automationSummary,
  type AutomationOrigin,
  type LeadAutomation,
} from '@/lib/automations';
import { memberName } from '@/lib/crm-access';
import type { Tag, TeamMember } from '@/lib/crm-types';
import { cn } from '@/lib/utils';

const fieldClass = 'block text-sm font-medium text-foreground';
const hintClass = 'mt-1.5 block text-xs font-normal text-muted-foreground';
const controlClass =
  'h-10 w-full rounded-lg border bg-background text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40';

/** Lista com a mesma altura e borda do campo de texto, e a seta afastada da borda. */
function SelectField({ children, ...props }: React.ComponentProps<'select'>) {
  return (
    <span className="relative mt-1.5 block">
      <select {...props} className={`${controlClass} appearance-none truncate pl-3 pr-10`}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    </span>
  );
}

function AutomationDialog({
  rule,
  tags,
  members,
  onClose,
}: {
  rule: LeadAutomation | null;
  tags: Tag[];
  members: TeamMember[];
  onClose: () => void;
}) {
  const { save } = useAutomationActions();
  const [origin, setOrigin] = useState<AutomationOrigin>(rule?.origin ?? 'whatsapp_ad');
  const [name, setName] = useState(rule?.name ?? ORIGIN_LABEL[rule?.origin ?? 'whatsapp_ad']);
  const [nameTouched, setNameTouched] = useState(rule !== null);
  const [formId, setFormId] = useState(rule?.form_id ?? '');
  const [tagIds, setTagIds] = useState<string[]>(rule?.tag_ids ?? []);
  const [ownerId, setOwnerId] = useState(rule?.owner_id ?? '');
  const forms = useMetaForms(origin === 'form');
  const [stageId, setStageId] = useState(rule?.stage_id ?? '');
  const pipelines = usePipelines();
  const stages = useStages();

  const toggleTag = (id: string) =>
    setTagIds((list) => (list.includes(id) ? list.filter((t) => t !== id) : [...list, id]));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast.error('Dê um nome para a automação.');
    if (!automationHasAction({ tag_ids: tagIds, owner_id: ownerId || null, stage_id: stageId || null })) {
      return toast.error('Escolha um pipeline, uma etiqueta ou um responsável.');
    }
    try {
      await save.mutateAsync({
        id: rule?.id ?? null,
        name,
        origin,
        formId: origin === 'form' && formId ? formId : null,
        tagIds,
        ownerId: ownerId || null,
        stageId: stageId || null,
      });
      toast.success('Automação salva');
      onClose();
    } catch {
      // o aviso de erro já saiu no hook
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{rule ? 'Editar automação' : 'Nova automação'}</DialogTitle>
            <DialogDescription>
              Todo lead novo que chegar por essa origem vai para a etapa, as etiquetas e o responsável escolhidos.
            </DialogDescription>
          </DialogHeader>
          <div className="-mx-1 max-h-[60vh] space-y-4 overflow-y-auto px-1 py-0.5">
            <label className={fieldClass}>
              Quando o lead chegar por
              <SelectField
                value={origin}
                onChange={(e) => {
                  const next = e.target.value as AutomationOrigin;
                  setOrigin(next);
                  setFormId('');
                  if (!nameTouched) setName(ORIGIN_LABEL[next]);
                }}
              >
                {ORIGINS.map((o) => (
                  <option key={o} value={o}>
                    {ORIGIN_LABEL[o]}
                  </option>
                ))}
              </SelectField>
              <span className={hintClass}>{ORIGIN_HINT[origin]}</span>
            </label>
            {origin === 'form' && (
              <label className={fieldClass}>
                Formulário
                <SelectField value={formId} onChange={(e) => setFormId(e.target.value)}>
                  <option value="">Qualquer formulário</option>
                  {(forms.data ?? []).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                  {formId && !(forms.data ?? []).some((f) => f.id === formId) && (
                    <option value={formId}>Formulário escolhido antes</option>
                  )}
                </SelectField>
              </label>
            )}
            <label className={fieldClass}>
              Nome da automação
              <Input
                className={`${controlClass} mt-1.5`}
                autoComplete="off"
                maxLength={60}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameTouched(true);
                }}
              />
            </label>
            <label className={fieldClass}>
              Mover para o pipeline
              <SelectField value={stageId} onChange={(e) => setStageId(e.target.value)}>
                <option value="">Não mover (fica em Novo lead)</option>
                {(pipelines.data ?? []).map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {(stages.data ?? [])
                      .filter((st) => st.pipeline_id === p.id)
                      .map((st) => (
                        <option key={st.id} value={st.id}>
                          {p.name} · {st.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </SelectField>
            </label>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-foreground">Aplicar as etiquetas</legend>
              {tags.length === 0 ? (
                <p className="text-xs text-muted-foreground">Ainda não há etiquetas. Crie na aba Etiquetas.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => {
                    const on = tagIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleTag(t.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                          on ? 'border-transparent text-white' : 'border-[var(--chat-border)] text-foreground hover:bg-muted',
                        )}
                        style={on ? { backgroundColor: t.color } : undefined}
                      >
                        {!on && <span className="size-2 rounded-full" style={{ backgroundColor: t.color }} aria-hidden />}
                        {t.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <label className={fieldClass}>
              Definir o responsável
              <SelectField value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Não definir</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {memberName(m)}
                  </option>
                ))}
              </SelectField>
              <span className={hintClass}>
                Só vale para o lead que nasce sem responsável. Quem já tem dono não é trocado.
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AutomationRow({
  rule,
  summary,
  onEdit,
}: {
  rule: LeadAutomation;
  summary: string;
  onEdit: () => void;
}) {
  const { setEnabled, remove, applyExisting } = useAutomationActions();
  const { ask: askConfirm, dialog: confirmDialog } = useConfirm();

  async function apply() {
    const ok = await askConfirm({
      title: `Aplicar “${rule.name}” aos leads que já existem?`,
      description:
        'As etiquetas entram em todos os leads dessa origem. O responsável só é definido onde está vazio. Só muda de etapa quem ainda está em Novo lead.',
      confirmLabel: 'Aplicar',
    });
    if (!ok) return;
    const res = await applyExisting.mutateAsync(rule.id).catch(() => null);
    if (res) {
      toast.success(
        `${res.tags_added} ${res.tags_added === 1 ? 'etiqueta aplicada' : 'etiquetas aplicadas'}` +
          (rule.owner_id ? ` e ${res.owners_set} ${res.owners_set === 1 ? 'responsável definido' : 'responsáveis definidos'}` : '') +
          (rule.stage_id ? ` · ${res.moved ?? 0} ${res.moved === 1 ? 'lead movido' : 'leads movidos'}` : ''),
      );
    }
  }

  return (
    <li className="space-y-2 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex flex-1 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={rule.enabled}
            disabled={setEnabled.isPending}
            onChange={(e) => setEnabled.mutate({ id: rule.id, enabled: e.target.checked })}
            aria-label={`${rule.enabled ? 'Desligar' : 'Ligar'} ${rule.name}`}
            className="size-4 accent-[var(--primary)]"
          />
          <span className={cn(!rule.enabled && 'text-muted-foreground line-through')}>{rule.name}</span>
        </label>
        <Button variant="ghost" size="sm" onClick={onEdit}>
          Editar
        </Button>
        <Button variant="ghost" size="sm" onClick={apply} disabled={applyExisting.isPending}>
          Aplicar aos leads atuais
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Excluir ${rule.name}`}
          onClick={async () => {
            const ok = await askConfirm({
              title: `Excluir a automação “${rule.name}”?`,
              description: 'Os leads que já receberam as etiquetas continuam com elas.',
              confirmLabel: 'Excluir',
              destructive: true,
            });
            if (ok) remove.mutate(rule.id);
          }}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{summary}</p>
      {confirmDialog}
    </li>
  );
}

export function AutomationsPanel() {
  const automations = useAutomations();
  const tags = useTags();
  const team = useTeam();
  const forms = useMetaForms(true);
  const pipelines = usePipelines();
  const stages = useStages();
  const [editing, setEditing] = useState<LeadAutomation | 'new' | null>(null);

  const members = (team.data ?? []).filter((m) => m.approved);
  const lookup = {
    tagName: (id: string) => (tags.data ?? []).find((t) => t.id === id)?.name ?? null,
    ownerName: (id: string) => {
      const m = members.find((x) => x.user_id === id);
      return m ? memberName(m) : null;
    },
    formName: (id: string) => (forms.data ?? []).find((f) => f.id === id)?.name ?? null,
    stageName: (id: string) => {
      const st = (stages.data ?? []).find((x) => x.id === id);
      if (!st) return null;
      const p = (pipelines.data ?? []).find((x) => x.id === st.pipeline_id);
      return p ? `${p.name} · ${st.name}` : st.name;
    },
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-base font-semibold tracking-tight">
            <Zap className="size-4" aria-hidden /> Automações
          </h2>
          <p className="text-xs text-muted-foreground">
            Lead de anúncio ou formulário entra sozinho; conversa comum, só se você enviar. Para cada origem,
            escolha o pipeline, as etiquetas e o responsável.
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus /> Nova automação
        </Button>
      </div>

      {automations.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : automations.error ? (
        <p className="rounded-lg bg-muted/40 px-4 py-4 text-sm text-muted-foreground">
          Não foi possível carregar as automações.
        </p>
      ) : (automations.data ?? []).length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--chat-border)] px-4 py-5 text-center text-sm text-muted-foreground">
          Nenhuma automação ainda. Exemplo: todo lead do Instagram recebe a etiqueta “Instagram” e vai para a Ana.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--chat-border)] rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)]">
          {(automations.data ?? []).map((rule) => (
            <AutomationRow
              key={rule.id}
              rule={rule}
              summary={automationSummary(rule, lookup)}
              onEdit={() => setEditing(rule)}
            />
          ))}
        </ul>
      )}

      {editing && (
        <AutomationDialog
          key={editing === 'new' ? 'new' : editing.id}
          rule={editing === 'new' ? null : editing}
          tags={tags.data ?? []}
          members={members}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

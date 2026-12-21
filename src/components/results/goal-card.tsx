'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Empty, Panel } from '@/components/results/charts';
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
import { useGoalProgress, useGoals, useMe, useSaveGoals, useTeam, type GoalChange } from '@/hooks/useCrm';
import { memberName } from '@/lib/crm-access';
import { formatBRL, parseBRL } from '@/lib/crm-format';
import type { TeamMember } from '@/lib/crm-types';
import {
  GOAL_KIND_LABEL,
  goalStatus,
  monthBounds,
  monthLabel,
  openValueFor,
  realizedFor,
  type Goal,
  type GoalKind,
  type GoalProgressData,
  type MonthBounds,
} from '@/lib/goals';
import { cn } from '@/lib/utils';

const KINDS: GoalKind[] = ['revenue', 'enrollments'];

function formatAmount(kind: GoalKind, value: number): string {
  return kind === 'revenue' ? formatBRL(value) || 'R$ 0' : String(Math.round(value));
}

function GoalBar({
  goal,
  data,
  bounds,
}: {
  goal: Goal;
  data: GoalProgressData;
  bounds: MonthBounds;
}) {
  const status = goalStatus({
    target: goal.target,
    realized: realizedFor(goal, data),
    daysElapsed: bounds.daysElapsed,
    daysTotal: bounds.daysTotal,
    daysLeft: bounds.daysLeft,
    open: goal.kind === 'revenue' ? openValueFor(goal, data) : null,
  });
  const unit = goal.kind === 'enrollments' ? ' matrículas' : '';
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{GOAL_KIND_LABEL[goal.kind]}</span>
        <span className={cn('tabular-nums', status.achieved && 'font-medium text-emerald-600 dark:text-emerald-400')}>
          {status.percent}% da meta
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${GOAL_KIND_LABEL[goal.kind]}: ${status.percent}% da meta`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={status.barPercent}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full', status.achieved ? 'bg-emerald-500' : 'bg-primary')}
          style={{ width: `${status.barPercent}%` }}
        />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {formatAmount(goal.kind, status.realized)} de {formatAmount(goal.kind, status.target)}
          {unit}
        </span>
        <span className="tabular-nums">
          {status.achieved
            ? 'Meta batida'
            : `Faltam ${formatAmount(goal.kind, status.remaining)}${unit}`}
        </span>
      </div>
      {!status.achieved && (
        <p className="text-xs text-muted-foreground">
          {status.projection !== null &&
            `No ritmo de hoje o mês fecha em ${formatAmount(goal.kind, status.projection)}${unit}, ${
              status.onTrack ? 'dentro da meta' : 'abaixo da meta'
            }. `}
          {status.projection === null && 'Ainda sem fechamentos no mês. '}
          {goal.kind === 'revenue' && status.neededPerDay !== null
            ? `Para bater, precisa de ${formatAmount('revenue', status.neededPerDay)} por dia.`
            : `Para bater, faltam ${formatAmount(goal.kind, status.remaining)}${unit} em ${bounds.daysLeft} ${
                bounds.daysLeft === 1 ? 'dia' : 'dias'
              }.`}
        </p>
      )}
      {status.coverage !== null && (
        <p className="text-xs text-muted-foreground">
          O que está em negociação ({formatBRL(openValueFor(goal, data))}){' '}
          {status.coverage >= 1 ? 'cobre tudo o que falta' : `cobre ${Math.round(status.coverage * 100)}% do que falta`}.
        </p>
      )}
    </div>
  );
}

const fieldKey = (ownerId: string | null, kind: GoalKind) => `${ownerId ?? 'company'}:${kind}`;

function toFieldText(kind: GoalKind, target: number): string {
  return kind === 'revenue' ? String(target).replace('.', ',') : String(target);
}

function GoalDialog({
  open,
  onClose,
  month,
  goals,
  members,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  goals: Goal[];
  members: TeamMember[];
}) {
  const save = useSaveGoals(month);
  const initial = useMemo(() => {
    const map: Record<string, string> = {};
    for (const g of goals) map[fieldKey(g.owner_id, g.kind)] = toFieldText(g.kind, g.target);
    return map;
  }, [goals]);
  const [values, setValues] = useState<Record<string, string>>(initial);

  const owners: { id: string | null; label: string }[] = [
    { id: null, label: 'Empresa (total)' },
    ...members.map((m) => ({ id: m.user_id, label: memberName(m) })),
  ];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const changes: GoalChange[] = [];
    for (const owner of owners) {
      for (const kind of KINDS) {
        const key = fieldKey(owner.id, kind);
        const text = (values[key] ?? '').trim();
        if (text === (initial[key] ?? '')) continue;
        if (text === '') {
          changes.push({ kind, ownerId: owner.id, target: null });
          continue;
        }
        const parsed = kind === 'revenue' ? parseBRL(text) : Number(text.replace(/\./g, ''));
        if (parsed === null || !Number.isFinite(parsed) || parsed < 0 || (kind === 'enrollments' && !Number.isInteger(parsed))) {
          toast.error(`Confira o valor de ${GOAL_KIND_LABEL[kind]} em ${owner.label}.`);
          return;
        }
        changes.push({ kind, ownerId: owner.id, target: parsed });
      }
    }
    if (changes.length === 0) {
      onClose();
      return;
    }
    try {
      await save.mutateAsync(changes);
      toast.success('Meta salva');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a meta');
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Meta de {monthLabel(month)}</DialogTitle>
            <DialogDescription>
              Deixe em branco o que não quiser acompanhar. Faturamento em reais e matrículas em quantidade.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
            {owners.map((owner) => (
              <fieldset key={owner.id ?? 'company'} className="space-y-2">
                <legend className="text-sm font-medium">{owner.label}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    Faturamento (R$)
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="30.000"
                      value={values[fieldKey(owner.id, 'revenue')] ?? ''}
                      onChange={(e) => setValues({ ...values, [fieldKey(owner.id, 'revenue')]: e.target.value })}
                    />
                  </label>
                  <label className="block space-y-1 text-xs text-muted-foreground">
                    Matrículas
                    <Input
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="5"
                      value={values[fieldKey(owner.id, 'enrollments')] ?? ''}
                      onChange={(e) => setValues({ ...values, [fieldKey(owner.id, 'enrollments')]: e.target.value })}
                    />
                  </label>
                </div>
              </fieldset>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Salvando…' : 'Salvar meta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Meta do mês no topo do Dashboard: sempre o mês de calendário, independente do filtro de período. */
export function GoalCard() {
  const me = useMe();
  const team = useTeam();
  const bounds = useMemo(() => monthBounds(), []);
  const goals = useGoals(bounds.month);
  const progress = useGoalProgress(bounds);
  const [editing, setEditing] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);

  const admin = me.data?.role === 'admin';
  const members = (team.data ?? []).filter((m) => m.approved);
  const nameOf = (id: string | null) => {
    if (id === null) return 'Empresa (total)';
    if (id === me.data?.user_id) return 'Sua meta';
    const m = members.find((x) => x.user_id === id);
    return m ? memberName(m) : 'Pessoa';
  };

  const groups = useMemo(() => {
    const list = goals.data ?? [];
    const owners = [...new Set(list.map((g) => g.owner_id))];
    owners.sort((a, b) => {
      if (a === null) return -1;
      if (b === null) return 1;
      return nameOf(a).localeCompare(nameOf(b), 'pt-BR');
    });
    return owners.map((owner) => ({
      owner,
      goals: KINDS.flatMap((kind) => list.filter((g) => g.owner_id === owner && g.kind === kind)),
    }));
    // nameOf depende de me e da equipe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goals.data, team.data, me.data]);

  const title = `Meta do mês · ${monthLabel(bounds.month)}`;
  const action = admin ? (
    <Button
      size="sm"
      variant="outline"
      onClick={() => {
        setDialogKey((k) => k + 1);
        setEditing(true);
      }}
    >
      {(goals.data ?? []).length > 0 ? 'Editar meta' : 'Definir meta'}
    </Button>
  ) : null;

  let body: React.ReactNode;
  if (goals.isLoading || progress.isLoading) {
    body = <Skeleton className="h-20 w-full" />;
  } else if (goals.error || progress.error || !progress.data) {
    body = (
      <Empty>
        Não foi possível carregar a meta.{' '}
        <button
          className="underline"
          onClick={() => {
            void goals.refetch();
            void progress.refetch();
          }}
        >
          Tentar de novo
        </button>
      </Empty>
    );
  } else if ((goals.data ?? []).length === 0) {
    body = (
      <Empty>
        {admin
          ? 'Nenhuma meta definida para este mês. Toque em Definir meta para acompanhar o faturamento e as matrículas.'
          : 'Nenhuma meta definida para este mês. Peça ao administrador para definir.'}
      </Empty>
    );
  } else {
    const data = progress.data;
    body = (
      <div className="space-y-5">
        {groups.map((group) => (
          <div key={group.owner ?? 'company'} className="space-y-3">
            {(groups.length > 1 || group.owner !== null) && (
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {nameOf(group.owner)}
              </h3>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {group.goals.map((goal) => (
                <GoalBar key={goal.id} goal={goal} data={data} bounds={bounds} />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <Panel
        title={title}
        subtitle="Considera as matrículas fechadas no mês, qualquer que seja o período escolhido abaixo."
        action={action}
      >
        {body}
      </Panel>
      {admin && (
        <GoalDialog
          key={dialogKey}
          open={editing}
          onClose={() => setEditing(false)}
          month={bounds.month}
          goals={goals.data ?? []}
          members={members}
        />
      )}
    </>
  );
}

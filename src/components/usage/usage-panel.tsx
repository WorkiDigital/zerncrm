'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Columns, Empty, Panel, StatCard } from '@/components/results/charts';
import { LEVEL_TEXT, ProgressBar } from '@/components/usage/usage-meter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useMe } from '@/hooks/useCrm';
import { useUsage, useUsageActions, useUsageSummary, useUsageSync } from '@/hooks/useUsage';
import { formatDateTimePt } from '@/lib/crm-format';
import { formatCount, formatUsd, type UsageLevel, type UsageMonth } from '@/lib/usage';
import { cn } from '@/lib/utils';

const DAY = 86_400_000;

/** Uma coluna por dia do mês até hoje (horário de Fortaleza, UTC-3 o ano todo). */
function dayColumns(u: UsageMonth) {
  const byDay = new Map(u.by_day.map((d) => [d.day, d]));
  const start = new Date(`${u.month}T00:00:00Z`);
  const local = new Date(Date.now() - 3 * 3_600_000);
  const today = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  const limit = today < lastDay ? today : lastDay;
  const cols: { label: string; value: number; note: string }[] = [];
  for (let t = start.getTime(); t <= limit.getTime(); t += DAY) {
    const key = new Date(t).toISOString().slice(0, 10);
    const row = byDay.get(key);
    cols.push({ label: key.slice(8), value: row?.out ?? 0, note: `${formatCount(row?.in ?? 0)} recebidas` });
  }
  return cols;
}

function monthLabel(u: UsageMonth) {
  return new Date(`${u.month}T12:00:00Z`).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function alertText(level: UsageLevel, pct: number, hasCard: boolean, allowance: number): string | null {
  if (level === 'over') {
    return hasCard
      ? `O limite grátis de ${formatCount(allowance)} mensagens passou. O excedente é cobrado na fatura da Zernio.`
      : `O limite de ${formatCount(allowance)} mensagens chegou. Sem cartão cadastrado, a Zernio recusa novos envios até o próximo mês.`;
  }
  if (level === 'critical' || level === 'warn') {
    return `Você já usou ${Math.round(pct)}% do limite grátis do mês.${hasCard ? '' : ' Sem cartão cadastrado, os envios param ao chegar em 100%.'}`;
  }
  return null;
}

function SettingsForm({ u }: { u: UsageMonth }) {
  const { saveSettings, saveAdjustment } = useUsageActions();
  const s = u.settings;
  const [hasCard, setHasCard] = useState(s.has_card);
  const [allowance, setAllowance] = useState(String(s.monthly_allowance));
  const [warn, setWarn] = useState(String(s.warn_pct));
  const [critical, setCritical] = useState(String(s.critical_pct));
  const [rate, setRate] = useState(String(s.overage_usd_per_message));
  const [delta, setDelta] = useState(String(u.adjust));
  const [note, setNote] = useState(u.adjust_note ?? '');

  async function saveAll() {
    const a = Number(allowance);
    const w = Number(warn);
    const c = Number(critical);
    const r = Number(rate.replace(',', '.'));
    const d = Number(delta);
    if (!Number.isInteger(a) || a <= 0) return toast.error('O limite mensal precisa ser um número inteiro maior que zero.');
    if (!Number.isInteger(w) || !Number.isInteger(c) || w < 1 || c > 100 || w > c) {
      return toast.error('Os alertas precisam ficar entre 1 e 100, com o primeiro menor ou igual ao segundo.');
    }
    if (!Number.isFinite(r) || r < 0) return toast.error('O preço por mensagem excedente é inválido.');
    if (!Number.isInteger(d)) return toast.error('O ajuste precisa ser um número inteiro (pode ser negativo).');
    try {
      await saveSettings.mutateAsync({
        has_card: hasCard,
        monthly_allowance: a,
        warn_pct: w,
        critical_pct: c,
        overage_usd_per_message: r,
      });
      await saveAdjustment.mutateAsync({ month: u.month, delta: d, note });
      toast.success('Configurações do consumo salvas');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar');
    }
  }

  const field = 'space-y-1 text-xs text-muted-foreground';
  return (
    <details className="rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4">
      <summary className="cursor-pointer text-sm font-semibold">Configurar consumo (admin)</summary>
      <div className="mt-3 space-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={hasCard} onChange={(e) => setHasCard(e.target.checked)} className="size-4" />
          Tenho cartão cadastrado na Zernio (o excedente é cobrado em vez de bloquear)
        </label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className={field}>
            Limite grátis por mês
            <Input inputMode="numeric" value={allowance} onChange={(e) => setAllowance(e.target.value)} />
          </label>
          <label className={field}>
            Alerta amarelo (%)
            <Input inputMode="numeric" value={warn} onChange={(e) => setWarn(e.target.value)} />
          </label>
          <label className={field}>
            Alerta vermelho (%)
            <Input inputMode="numeric" value={critical} onChange={(e) => setCritical(e.target.value)} />
          </label>
          <label className={field}>
            US$ por msg excedente
            <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <label className={field}>
            Ajuste manual do mês (+/−)
            <Input inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} />
          </label>
          <label className={field}>
            Motivo do ajuste
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: igualar ao e-mail da Zernio" />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          O ajuste soma (ou subtrai) mensagens do contador só neste mês. Use para igualar ao número do e-mail ou da
          fatura da Zernio quando houver envios que o CRM não viu.
        </p>
        <Button size="sm" onClick={() => void saveAll()} disabled={saveSettings.isPending || saveAdjustment.isPending}>
          Salvar
        </Button>
      </div>
    </details>
  );
}

/** Seção "Consumo" de /resultados: o medidor da Zernio com previsão, gráfico por dia e alertas. */
export function UsagePanel() {
  const usage = useUsage();
  const summary = useUsageSummary();
  const { sync, syncing } = useUsageSync();
  const { data: me } = useMe();

  if (usage.isLoading) return <Skeleton id="consumo" className="h-48 w-full" />;
  if (usage.error || !summary) {
    return (
      <section id="consumo">
        <Empty>
          Não foi possível carregar o consumo de mensagens.{' '}
          <button className="underline" onClick={() => void usage.refetch()}>
            Tentar de novo
          </button>
        </Empty>
      </section>
    );
  }

  const { usage: u, total, pct, level, over, projected, perLead } = summary;
  const s = u.settings;
  const alert = alertText(level, pct, s.has_card, s.monthly_allowance);
  const projectedOver = Math.max(0, projected - s.monthly_allowance);
  const columns = dayColumns(u);

  return (
    <section id="consumo" className="scroll-mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Consumo de mensagens</h2>
          <p className="text-xs text-muted-foreground">
            Mensagens enviadas em {monthLabel(u)}, como a Zernio conta.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void sync()} disabled={syncing}>
          {syncing ? 'Sincronizando…' : 'Sincronizar agora'}
        </Button>
      </div>

      {alert && (
        <p
          role="alert"
          className={cn(
            'rounded-lg border px-3 py-2 text-sm',
            level === 'warn'
              ? 'border-orange-500/50 bg-orange-500/10 text-orange-800 dark:text-orange-300'
              : 'border-red-500/50 bg-red-500/10 text-red-800 dark:text-red-300',
          )}
        >
          {alert}
        </p>
      )}

      <Panel title="Limite do mês">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className={cn('text-2xl font-semibold tabular-nums', LEVEL_TEXT[level])}>
              {formatCount(total)}
            </span>
            <span className="text-sm text-muted-foreground tabular-nums">
              de {formatCount(s.monthly_allowance)} · {Math.round(pct)}%
            </span>
          </div>
          <ProgressBar pct={pct} level={level} className="h-3" />
          {u.adjust !== 0 && (
            <p className="text-xs text-muted-foreground">
              Inclui ajuste manual de {u.adjust > 0 ? '+' : ''}
              {formatCount(u.adjust)}
              {u.adjust_note ? ` (${u.adjust_note})` : ''}.
            </p>
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Previsão do mês"
          value={formatCount(projected)}
          hint={
            projectedOver > 0
              ? `${formatCount(projectedOver)} acima do limite${s.has_card ? ` · cerca de ${formatUsd(projectedOver * s.overage_usd_per_message)}` : ''}`
              : 'dentro do limite'
          }
        />
        <StatCard
          label="Excedente até agora"
          value={over.messages > 0 ? formatUsd(over.usd) : 'Nenhum'}
          hint={
            over.messages > 0
              ? `${formatCount(over.messages)} msg · ${s.has_card ? 'cobrado pela Zernio' : 'sem cartão: envios recusados'}`
              : `US$ ${String(s.overage_usd_per_message).replace('.', ',')} por msg após o limite`
          }
        />
        <StatCard
          label="Média por lead"
          value={perLead === null ? '—' : `${perLead.toFixed(1).replace('.', ',')} msg`}
          hint={`${formatCount(u.leads_messaged)} ${u.leads_messaged === 1 ? 'lead' : 'leads'} com envio no mês`}
        />
        <StatCard
          label="Recebidas"
          value={formatCount(u.received)}
          hint="não entram no limite da Zernio"
        />
      </div>

      <Panel title="Enviadas por dia" subtitle="Passe o mouse para ver o dia e as recebidas.">
        {columns.every((c) => c.value === 0) ? (
          <Empty>Nenhum envio registrado neste mês ainda.</Empty>
        ) : (
          <Columns ariaLabel="Mensagens enviadas por dia" data={columns} />
        )}
      </Panel>

      <p className="text-xs text-muted-foreground">
        O CRM conta cada envio feito aqui na hora em que a Zernio confirma e, a cada poucos minutos, lê da Zernio as
        recebidas e os envios feitos fora do CRM. Guardamos só sentido, horário e tipo, nunca o texto.{' '}
        {u.recording_since
          ? `O registro começou em ${formatDateTimePt(u.recording_since)}; o que veio antes não entra (use o ajuste manual). `
          : 'Ainda não há registros. '}
        {u.synced_at ? `Última leitura da Zernio: ${formatDateTimePt(u.synced_at)}. ` : ''}
        O mês segue o calendário em UTC.
      </p>

      {me?.role === 'admin' && (
        <SettingsForm key={`${JSON.stringify(u.settings)}|${u.adjust}|${u.adjust_note}`} u={u} />
      )}
    </section>
  );
}

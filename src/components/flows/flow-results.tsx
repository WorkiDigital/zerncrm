'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, SlidersHorizontal, TrendingDown } from 'lucide-react';
import { ResultStepsDialog } from '@/components/flows/result-steps-dialog';
import { selectClass } from '@/components/pipeline/lead-sections';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFlowList, useFlowResults } from '@/hooks/useFlows';
import { formatBRL } from '@/lib/crm-format';
import { blockTitle } from '@/lib/flows/blocks';
import { biggestDrop, FEW_PEOPLE, funnelOf, stepsOf, waitLabel, type FlowResults as Results } from '@/lib/flows/results';
import { TYPE_LABEL } from '@/lib/flows/types';
import { conversationUrl } from '@/lib/conversation-url';
import { cn } from '@/lib/utils';

const PERIODS = [
  { days: 7, label: '7 dias' },
  { days: 30, label: '30 dias' },
  { days: 0, label: 'Desde o começo' },
];
const fmt = (n: number) => n.toLocaleString('pt-BR');
const count = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;
const card = 'rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4';

/** Se o fluxo vende, onde perde gente, o que o robô não entende e qual anúncio traz quem fecha. */
export function FlowResults() {
  const list = useFlowList();
  const flows = list.data ?? [];
  const [picked, setPicked] = useState('');
  const [days, setDays] = useState(30);
  const flow = flows.find((f) => f.id === picked) ?? flows[0];
  // Começo do dia, para o período não mudar a cada segundo.
  const since = useMemo(() => {
    if (!days) return null;
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days + 1);
    return d.toISOString();
  }, [days]);
  const results = useFlowResults(flow?.id ?? null, since);

  if (list.isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (list.isError) return <p className="py-10 text-center text-sm">Não foi possível carregar os resultados. Recarregue a página.</p>;
  if (!flow) return <p className="rounded-xl border border-dashed border-[var(--chat-border)] px-6 py-12 text-center text-sm text-muted-foreground">Os números aparecem depois que um fluxo for ao ar.</p>;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Fluxo" className={cn(selectClass, 'h-10 w-auto max-w-full bg-[var(--chat-surface)]')} value={flow.id} onChange={(e) => setPicked(e.target.value)}>
          {flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <div role="group" aria-label="Período" className="flex rounded-lg bg-muted p-[3px]">
          {PERIODS.map((p) => (
            <button key={p.days} type="button" aria-pressed={days === p.days} onClick={() => setDays(p.days)} className={cn('h-9 rounded-md px-3 text-sm', days === p.days ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground')}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {results.isError ? (
        <p className="py-10 text-center text-sm">Não foi possível carregar os números deste fluxo.</p>
      ) : !results.data ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <ResultsView key={flow.id} flowId={flow.id} r={results.data} days={days} />
      )}
    </section>
  );
}

export function ResultsView({ flowId, r, days }: { flowId: string; r: Results; days: number }) {
  const [editing, setEditing] = useState(false);
  const steps = stepsOf(r);
  const rows = funnelOf(r);
  const goal = rows.find((x) => x.key === steps.at(-1));
  const drop = biggestDrop(rows);
  const change = r.entered_before ? Math.round(((r.entered - r.entered_before) / r.entered_before) * 100) : null;
  const { team } = r;

  if (!r.entered && !team.waiting)
    return <p className="rounded-xl border border-dashed border-[var(--chat-border)] px-6 py-12 text-center text-sm text-muted-foreground">Ninguém entrou neste fluxo {days ? 'neste período' : 'ainda'}.</p>;

  return (
    <>
      {r.entered > 0 && r.entered < FEW_PEOPLE && (
        <p className="rounded-xl bg-[var(--chat-warning-bg)] px-4 py-3 text-sm text-[var(--chat-warning-fg)]">
          {r.entered === 1 ? 'Só 1 pessoa entrou' : `Só ${r.entered} pessoas entraram`} no período. Espere cerca de {FEW_PEOPLE} antes de mudar o fluxo ou o anúncio por causa destes números.
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Entraram" value={fmt(r.entered)} note={change === null ? 'pessoas no fluxo' : `${change > 0 ? '+' : ''}${change}% em relação aos ${days} dias antes`} />
        <Tile label={goal?.label ?? 'Responderam'} value={fmt((goal ?? rows[1]).people)} note={`${(goal ?? rows[1]).share}% de quem entrou`} />
        <Tile
          label="Fecharam"
          value={fmt(r.won)}
          note={r.won_value ? `${formatBRL(r.won_value)}${r.won_without_value ? ` · ${count(r.won_without_value, 'venda sem valor', 'vendas sem valor')}` : ''}` : r.won ? 'Preencha o valor nos cards' : 'cards na etapa de ganho'}
        />
        <Tile
          label="Espera pela equipe"
          value={team.median_minutes === null ? '—' : waitLabel(team.median_minutes)}
          note={team.waiting ? `${fmt(team.waiting)} esperando agora` : team.handoffs ? 'ninguém esperando agora' : 'o robô não chamou a equipe'}
          alert={team.waiting > 0}
        />
      </dl>

      {team.waiting > 0 && (
        <Block title="Esperando a equipe agora" hint="O robô chamou uma pessoa e ninguém respondeu ainda.">
          <ul className="divide-y divide-[var(--chat-border)]">
            {team.waiting_list.map((w) => (
              <li key={`${w.account_id}:${w.conversation_id}`}>
                <Link href={conversationUrl(w.account_id, w.conversation_id)} className="flex min-h-11 items-center gap-3 rounded-md text-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <span className="min-w-0 flex-1 truncate font-medium">{w.name?.trim() || 'Sem nome'}</span>
                  <span className="flex-none text-[13px] text-[var(--chat-warning-fg)] tabular-nums">há {waitLabel((Date.now() - Date.parse(w.since)) / 60_000)}</span>
                  <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          {team.waiting > team.waiting_list.length && <p className="mt-2 text-xs text-muted-foreground">E mais {fmt(team.waiting - team.waiting_list.length)}.</p>}
        </Block>
      )}

      {r.entered > 0 && (
        <>
          <Block
            title="Onde as pessoas param"
            action={
              <Button variant="ghost" size="sm" className="h-10" onClick={() => setEditing(true)}>
                <SlidersHorizontal className="size-4" /> Etapas
              </Button>
            }
          >
            <ol className="space-y-2.5">
              {rows.map((x) => (
                <li key={x.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[230px_1fr_96px]">
                  <span className="min-w-0 truncate text-[13px] font-medium" title={x.label}>
                    {x.label}
                  </span>
                  <Bar share={x.share} />
                  <span className="text-right text-[13px] tabular-nums">
                    {fmt(x.people)} <span className="text-muted-foreground">· {x.share}%</span>
                  </span>
                </li>
              ))}
            </ol>
            {drop && r.entered >= FEW_PEOPLE && (
              <p className="mt-4 flex gap-2 text-[13px]">
                <TrendingDown className="mt-0.5 size-4 flex-none text-destructive" aria-hidden />
                <span>
                  <strong className="font-semibold">Maior perda:</strong> {count(drop.lost, 'pessoa', 'pessoas')} entre “{drop.from.label}” e “{drop.to.label}”.
                </span>
              </p>
            )}
            {!r.reply_since && <p className="mt-3 text-xs text-muted-foreground">As respostas começam a ser contadas a partir da próxima pessoa que responder.</p>}
            {r.reply_since && (!days || Date.now() - Date.parse(r.reply_since) < days * 86_400_000) && (
              <p className="mt-3 text-xs text-muted-foreground">Respostas contadas desde {new Date(r.reply_since).toLocaleDateString('pt-BR')}.</p>
            )}
          </Block>
          <div className="grid gap-4 lg:grid-cols-2">
            <Block title="O que o robô não entendeu" hint="Frases que mandaram a pessoa para a equipe ou ficaram sem resposta.">
              {r.unknown.length ? (
                <ul className="divide-y divide-[var(--chat-border)]">
                  {r.unknown.map((u) => {
                    const at = r.nodes.find((n) => n.id === u.node);
                    return (
                      <li key={u.text} className="flex items-start gap-3 py-2 text-[13px]">
                        <span className="min-w-0 flex-1">
                          <span className="block break-words">“{u.text}”</span>
                          {at && <span className="text-xs text-muted-foreground">em {blockTitle(at)}</span>}
                        </span>
                        <span className="flex-none text-muted-foreground tabular-nums">{count(u.times, 'vez', 'vezes')}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhuma frase por enquanto.</p>
              )}
            </Block>
            <Block title="Qual anúncio traz quem fecha" hint={goal ? `Entradas, quem chegou em “${goal.label}” e vendas.` : 'Entradas e vendas.'}>
              <ul className="divide-y divide-[var(--chat-border)]">
                {r.ads.map((a) => (
                  <li key={a.name ?? ''} className="py-2 text-[13px]">
                    <span className={cn('block break-words', a.name ? 'font-medium' : 'text-muted-foreground')}>{a.name ?? 'Sem anúncio identificado'}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {count(a.entered, 'entrou', 'entraram')}
                      {goal && ` · ${count(a.goal, 'chegou', 'chegaram')}`} · {count(a.won, 'venda', 'vendas')}
                      {a.value > 0 && ` · ${formatBRL(a.value)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </Block>
          </div>
          {r.not_sent > 0 && <p className="text-sm text-destructive">{count(r.not_sent, 'mensagem não saiu', 'mensagens não saíram')} neste período.</p>}
          <Blocks r={r} />
        </>
      )}
      {editing && <ResultStepsDialog flowId={flowId} nodes={r.nodes} current={steps} custom={!!r.steps} onClose={() => setEditing(false)} />}
    </>
  );
}

function Tile({ label, value, note, alert }: { label: string; value: string; note: string; alert?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3.5">
      <dt className="truncate text-xs text-muted-foreground" title={label}>
        {label}
      </dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
      <dd className={cn('mt-0.5 text-xs', alert ? 'font-medium text-[var(--chat-warning-fg)]' : 'text-muted-foreground')}>{note}</dd>
    </div>
  );
}

function Block({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={card}>
      <div className={cn('mb-3 flex justify-between gap-3', action ? 'items-center' : 'items-start')}>
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

const Bar = ({ share }: { share: number }) => (
  <span className="order-3 col-span-2 h-2.5 rounded-r bg-muted sm:order-none sm:col-span-1" aria-hidden>
    <span className="block h-full rounded-r bg-[var(--flow-gold)]" style={{ width: `${Math.min(100, share)}%` }} />
  </span>
);

/** O detalhe, bloco a bloco: quem passou, quem não respondeu e o que cada um escolheu. */
function Blocks({ r }: { r: Results }) {
  const rows = r.nodes
    .filter((n) => n.type !== 'trigger')
    .map((n) => ({ n, people: r.people[n.id] ?? 0 }))
    .filter((x) => x.people)
    .sort((a, b) => b.people - a.people);
  return (
    <details className={cn(card, 'group')}>
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold outline-none focus-visible:underline [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden /> Detalhe por bloco
      </summary>
      <ul className="mt-3 divide-y divide-[var(--chat-border)]">
        {rows.map(({ n, people }) => {
          const choices = r.choices.filter((c) => c.node === n.id);
          return (
            <li key={n.id} className="py-2 text-[13px]">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="font-medium">{blockTitle(n)}</span>
                  {n.data.label && <span className="text-muted-foreground"> · {TYPE_LABEL[n.type]}</span>}
                </span>
                <span className="flex-none tabular-nums">{count(people, 'pessoa', 'pessoas')}</span>
              </span>
              {(choices.length > 0 || r.timeouts[n.id] > 0) && (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {[...choices.map((c) => `${c.title}: ${fmt(c.people)}`), ...(r.timeouts[n.id] ? [`Não respondeu: ${fmt(r.timeouts[n.id])}`] : [])].join(' · ')}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

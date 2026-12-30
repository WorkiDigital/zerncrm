'use client';

import { useMemo, useState } from 'react';
import { FileText, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { MessagePreview } from '@/components/flows/message-preview';
import { TemplateEditor } from '@/components/flows/template-editor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useTemplateActions, useTemplateDrafts, useTemplates } from '@/hooks/useTemplates';
import type { ZernioTemplate } from '@/lib/types';
import { cn } from '@/lib/utils';
import { EMPTY_DRAFT, fromLibrary, fromTemplate, groupOf, LIBRARY, reasonOf, STATUS_LABEL, variablesOf, type TemplateDraft } from '@/lib/whatsapp/template-draft';

type View = 'review' | 'approved' | 'rejected' | 'library';
const VIEWS: { value: View; label: string; help: string; empty: string }[] = [
  { value: 'review', label: 'Para aprovar', help: 'Rascunhos e modelos que a Meta está analisando. Ainda não podem ser enviados.', empty: 'Nenhum rascunho nem modelo em análise.' },
  { value: 'approved', label: 'Aprovados', help: 'Prontos para usar nos fluxos e nas conversas depois das 24 horas.', empty: 'Nenhum modelo aprovado ainda.' },
  { value: 'rejected', label: 'Recusados', help: 'A Meta recusou ou parou estes modelos. Corrija e envie com outro nome.', empty: 'Nenhum modelo recusado.' },
  { value: 'library', label: 'Biblioteca da Meta', help: 'Textos prontos da Meta. O texto é fixo: você escolhe o nome e o destino dos botões.', empty: 'Nenhum texto encontrado.' },
];

interface Row {
  key: string;
  title: string;
  about: string;
  status: string;
  tone: 'good' | 'wait' | 'bad' | 'plain';
  reason?: string | null;
  draft: TemplateDraft;
  action?: { label: string; run: () => void };
  remove?: () => void;
}

const TONE = {
  good: 'bg-[#2f6f4f] text-white',
  wait: 'bg-[var(--chat-warning-bg)] text-[var(--chat-warning-fg)]',
  bad: 'bg-destructive/10 text-destructive',
  plain: 'bg-muted text-foreground',
};
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const about = (d: TemplateDraft) =>
  [d.category === 'MARKETING' ? 'Marketing' : 'Utilidade', count(variablesOf(d.body).length, 'variável', 'variáveis'), count(d.buttons.length, 'botão', 'botões')].join(' · ');

export function TemplateList() {
  const live = useTemplates();
  const drafts = useTemplateDrafts();
  const actions = useTemplateActions(live.accountId);
  const [view, setView] = useState<View>('review');
  const [picked, setPicked] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id?: string; draft: TemplateDraft } | null>(null);
  const taken = useMemo(() => new Set((live.templates ?? []).map((t) => t.name)), [live.templates]);

  const fromMeta = (t: ZernioTemplate): Row => {
    const group = groupOf(t.status);
    const draft = fromTemplate(t);
    return {
      key: `meta:${t.id ?? `${t.name}:${t.language}`}`, title: t.name, about: about(draft), status: STATUS_LABEL[t.status] ?? t.status, draft,
      tone: group === 'approved' ? 'good' : group === 'rejected' ? 'bad' : 'wait', reason: group === 'rejected' ? reasonOf(t) : null,
      action: group === 'rejected' ? { label: 'Corrigir', run: () => setEditing({ draft }) } : undefined,
    };
  };
  const rows: Record<View, Row[]> = {
    review: [
      ...(drafts.data ?? []).map((r): Row => ({
        key: `draft:${r.id}`, title: r.draft.name || 'Sem nome', about: about(r.draft), status: 'Rascunho', tone: 'plain', draft: r.draft,
        action: { label: 'Editar e enviar', run: () => setEditing({ id: r.id, draft: r.draft }) },
        remove: () => actions.remove.mutate(r.id),
      })),
      ...(live.templates ?? []).filter((t) => groupOf(t.status) === 'review').map(fromMeta),
    ],
    approved: (live.templates ?? []).filter((t) => groupOf(t.status) === 'approved').map(fromMeta),
    rejected: (live.templates ?? []).filter((t) => groupOf(t.status) === 'rejected').map(fromMeta),
    library: LIBRARY.filter((t) => `${t.use} ${t.name} ${t.group} ${t.body}`.toLowerCase().includes(search.trim().toLowerCase())).map((t): Row => ({
      key: `lib:${t.name}`, title: t.use, about: `${t.group} · ${about(fromLibrary(t))}`, status: 'Pronto da Meta', tone: 'plain', draft: fromLibrary(t),
      action: { label: 'Usar este', run: () => setEditing({ draft: fromLibrary(t) }) },
    })),
  };
  const now = VIEWS.find((v) => v.value === view)!;
  const list = rows[view];
  const current = list.find((r) => r.key === picked) ?? list[0];
  const loading = view !== 'library' && (live.isLoading || drafts.isLoading);
  const failed = view !== 'library' && (live.isError || (view === 'review' && drafts.isError));

  return (
    <section className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Modelos do WhatsApp</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" className="size-10" disabled={!live.accountId || live.isFetching} aria-label="Atualizar a situação" title="Atualizar a situação" onClick={() => void live.refetch()}>
            <RefreshCw className={cn('size-4', live.isFetching && 'animate-spin')} />
          </Button>
          <Button className="h-10" onClick={() => setEditing({ draft: EMPTY_DRAFT })}>
            <Plus /> Novo modelo
          </Button>
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Situação dos modelos">
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            aria-pressed={v.value === view}
            onClick={() => setView(v.value)}
            className={cn('h-11 flex-none rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', v.value === view ? 'border-[var(--flow-lead-border)] bg-[var(--flow-lead-bg)]' : 'border-[var(--chat-border)] bg-[var(--chat-surface)]')}
          >
            {v.label} ({v.value === 'library' ? LIBRARY.length : rows[v.value].length})
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{now.help}</p>
      {live.noAccount && <p className="rounded-lg bg-[var(--chat-warning-bg)] px-3 py-2.5 text-sm text-[var(--chat-warning-fg)]">Nenhuma conta de WhatsApp conectada. Você pode escrever rascunhos, mas não enviar para a Meta.</p>}
      {view === 'library' && <Input className="h-11 bg-[var(--chat-surface)]" type="search" aria-label="Buscar na biblioteca" placeholder="Buscar por assunto ou texto" value={search} onChange={(e) => setSearch(e.target.value)} />}

      {loading ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : failed ? (
        <div className="rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-6 text-center text-sm">
          Não foi possível carregar os modelos.{' '}
          <button type="button" className="min-h-11 font-medium text-primary underline" onClick={() => void Promise.all([live.refetch(), drafts.refetch()])}>
            Tentar de novo
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--chat-border)] bg-[var(--chat-surface)] px-6 py-12 text-center">
          <FileText className="size-7 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{now.empty}</p>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <ul className="min-w-0 space-y-2.5">
            {list.map((r) => (
              <li key={r.key} className={cn('flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center', r === current ? 'border-[var(--flow-lead-border)] bg-[var(--flow-lead-bg)]' : 'border-[var(--chat-border)] bg-[var(--chat-surface)]')}>
                <button type="button" aria-pressed={r === current} onClick={() => setPicked(r.key)} className="min-w-0 flex-1 space-y-1 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold break-all">{r.title}</span>
                    <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[r.tone])}>{r.status}</span>
                  </span>
                  <span className="block text-[13px] text-muted-foreground">{r.about}</span>
                  {r.reason && <span className="block text-[13px] text-destructive">{r.reason}</span>}
                </button>
                {(r.action || r.remove) && (
                  <span className="flex flex-none gap-1.5">
                    {r.action && (
                      <Button variant="outline" className="h-10" onClick={r.action.run}>
                        {r.action.label}
                      </Button>
                    )}
                    {r.remove && (
                      <Button variant="ghost" size="icon" className="size-10 text-muted-foreground" aria-label={`Excluir o rascunho ${r.title}`} disabled={actions.remove.isPending} onClick={r.remove}>
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {current && (
            <aside className="space-y-2 lg:sticky lg:top-0">
              <h3 className="text-sm font-semibold">Como a pessoa recebe</h3>
              <MessagePreview header={current.draft.header} body={current.draft.body} footer={current.draft.footer} values={current.draft.examples} buttons={current.draft.buttons.map((b) => b.text)} />
              <p className="text-[13px] leading-normal text-muted-foreground">Modelos existem só no WhatsApp. O Instagram não tem modelo aprovado.</p>
            </aside>
          )}
        </div>
      )}
      {editing && <TemplateEditor id={editing.id} initial={editing.draft} taken={taken} actions={actions} canSubmit={!!live.accountId && !!live.templates} onClose={() => { setEditing(null); setView('review'); }} />}
    </section>
  );
}

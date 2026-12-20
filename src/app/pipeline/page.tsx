'use client';

import { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { CrmNav } from '@/components/pipeline/crm-nav';
import { LeadCard } from '@/components/pipeline/lead-card';
import { LeadPanel } from '@/components/pipeline/lead-panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useLeads, useLeadSync, useStages, useTeam } from '@/hooks/useCrm';
import { useStageMove } from '@/hooks/useStageMove';
import { formatBRL } from '@/lib/crm-format';
import type { Lead } from '@/lib/crm-types';
import { cn } from '@/lib/utils';

function matches(lead: Lead, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  const digits = q.replace(/\D/g, '');
  const haystack = [
    lead.name,
    lead.source.campaignName,
    ...Object.values(lead.form_answers ?? {}),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (haystack.includes(needle)) return true;
  return digits.length >= 3 && (lead.phone ?? '').replace(/\D/g, '').includes(digits);
}

export default function PipelinePage() {
  const stages = useStages();
  const leads = useLeads();
  const { data: team = [] } = useTeam();
  const { sync, syncing } = useLeadSync();
  const { requestMove, dialog: stageDialog } = useStageMove(stages.data ?? []);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);

  const visible = useMemo(
    () => (leads.data ?? []).filter((l) => matches(l, query.trim())),
    [leads.data, query],
  );
  const byStage = useMemo(() => {
    const map = new Map<string, Lead[]>();
    for (const lead of visible) {
      const list = map.get(lead.stage_id) ?? [];
      list.push(lead);
      map.set(lead.stage_id, list);
    }
    return map;
  }, [visible]);
  const ownerName = (id: string | null) =>
    id ? team.find((m) => m.user_id === id)?.email.split('@')[0] : undefined;
  const openLead = leads.data?.find((l) => l.id === openId) ?? null;

  function dropOn(stageId: string) {
    const lead = leads.data?.find((l) => l.id === draggingId);
    setDraggingId(null);
    setOverStage(null);
    if (lead) requestMove(lead, stageId);
  }

  return (
    <div className="flex h-dvh flex-col bg-[var(--chat-canvas)] text-foreground">
      <CrmNav active="pipeline">
        <div className="relative hidden sm:block">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar lead"
            className="h-8 w-56 pl-8"
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Atualizar leads"
          disabled={syncing}
          onClick={() => void sync()}
        >
          <RefreshCw className={cn('size-4', syncing && 'animate-spin')} />
        </Button>
      </CrmNav>

      {(leads.error || stages.error) && (
        <p role="alert" className="border-b border-[var(--chat-border)] p-3 text-sm text-destructive">
          Não foi possível carregar o pipeline:{' '}
          {((leads.error ?? stages.error) as Error).message}
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
        {stages.isLoading || leads.isLoading
          ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-64 w-72 flex-none" />)
          : (stages.data ?? []).map((stage) => {
              const items = byStage.get(stage.id) ?? [];
              const total = items.reduce((sum, l) => sum + (l.deal_value ?? 0), 0);
              return (
                <section
                  key={stage.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverStage(stage.id);
                  }}
                  onDragLeave={() => setOverStage((s) => (s === stage.id ? null : s))}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOn(stage.id);
                  }}
                  className={cn(
                    'flex w-72 flex-none flex-col rounded-xl border border-[var(--chat-border)] bg-[var(--chat-hover)]/60',
                    overStage === stage.id && 'border-primary bg-accent',
                  )}
                >
                  <header className="flex items-center gap-2 px-3 py-2.5">
                    <span className="size-2.5 rounded-full" style={{ background: stage.color }} />
                    <h2 className="text-sm font-semibold">{stage.name}</h2>
                    <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                      {total > 0 && (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {formatBRL(total)}
                        </span>
                      )}
                      {items.length}
                    </span>
                  </header>
                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2 pt-0">
                    {items.map((lead) => (
                      <LeadCard
                        key={lead.id}
                        lead={lead}
                        stageKind={stage.kind}
                        ownerName={ownerName(lead.owner_id)}
                        dragging={draggingId === lead.id}
                        onOpen={() => setOpenId(lead.id)}
                        onDragStart={() => setDraggingId(lead.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setOverStage(null);
                        }}
                      />
                    ))}
                    {items.length === 0 && (
                      <p className="px-1 py-6 text-center text-xs text-muted-foreground">
                        Nenhum lead aqui
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
      </div>

      <LeadPanel lead={openLead} stages={stages.data ?? []} onClose={() => setOpenId(null)} />
      {stageDialog}
    </div>
  );
}

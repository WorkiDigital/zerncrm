'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Check, Copy, KanbanSquare, PanelRightClose, PanelRightOpen, RefreshCw, UserPlus, UserRound, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { LeadPanel } from '@/components/pipeline/lead-panel';
import {
  DealSection,
  FormAnswersSection,
  HistorySection,
  NotesSection,
  OriginSection,
  StageOwnerFields,
  dueClass,
} from '@/components/pipeline/lead-sections';
import { LeadAvatar } from '@/components/pipeline/lead-avatar';
import { TagsSection } from '@/components/pipeline/lead-tags';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PlatformIcon, PLATFORM_LABELS } from '@/components/platform-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { useLeadConversations, useLeads, useLeadSync, useSendToPipeline, useStages, useMe, useUpdateLead } from '@/hooks/useCrm';
import { useStageMove } from '@/hooks/useStageMove';
import type { Lead, PipelineStage } from '@/lib/crm-types';
import { leadContact } from '@/lib/instagram-lead';
import { leadOfConversation } from '@/lib/lead-conversations';
import { canViewResults } from '@/lib/crm-access';
import { dueState, formatBRL, formatDateTimePt } from '@/lib/crm-format';
import { isGroupConversation } from '@/lib/inbox-filters';
import { cn } from '@/lib/utils';
import { conversationDisplayName } from '@/lib/format';
import type { Conversation, Selection } from '@/lib/types';

function useConversationLead(selected: Selection | null) {
  const leads = useLeads();
  const links = useLeadConversations();
  const lead = selected
    ? leadOfConversation(leads.data ?? [], links.data ?? [], selected.accountId, selected.conversationId)
    : null;
  // Sem as segundas conversas ainda, a tela diria "não é um lead" por um instante.
  return { lead, isLoading: leads.isLoading || links.isLoading };
}

/** Botão do cabeçalho da conversa (telas médias e pequenas) que abre a ficha do lead. */
export function LeadPanelButton({
  selected,
  conversation,
  desktopOpen = true,
  onToggleDesktop,
}: {
  selected: Selection | null;
  conversation: Conversation | null;
  desktopOpen?: boolean;
  onToggleDesktop?: () => void;
}) {
  const stages = useStages();
  const { lead } = useConversationLead(selected);
  const send = useSendToPipeline();
  const [open, setOpen] = useState(false);
  const group = !!conversation && isGroupConversation(conversation);
  if (!selected || !conversation) return null;

  return (
    <>
      {onToggleDesktop && (
        <Button
          variant="outline"
          size="sm"
          className="hidden rounded-lg border-[var(--chat-border)] xl:inline-flex"
          onClick={onToggleDesktop}
          aria-expanded={desktopOpen}
          aria-controls="inbox-lead-panel"
          aria-label={desktopOpen ? 'Ocultar ficha da conversa' : 'Mostrar ficha da conversa'}
        >
          {desktopOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
          <span className="hidden 2xl:inline">{group ? 'Grupo' : 'Dados do lead'}</span>
        </Button>
      )}
      {lead && !group ? (
        <>
          <Button variant="ghost" size="icon" className="text-muted-foreground xl:hidden" onClick={() => setOpen(true)} title="Ficha do lead" aria-label="Ficha do lead">
            <UserRound className="size-4" />
          </Button>
          <LeadPanel lead={open ? lead : null} stages={stages.data ?? []} onClose={() => setOpen(false)} hideConversationLink />
        </>
      ) : !group && conversation.platform === 'instagram' ? (
        <Button variant="ghost" size="icon" className="text-muted-foreground xl:hidden" disabled={send.isPending} onClick={() => send.mutate(conversation)} title="Enviar para o pipeline" aria-label="Enviar para o pipeline">
          <UserPlus className="size-4" />
        </Button>
      ) : null}
    </>
  );
}

/** Coluna ao lado da conversa (telas grandes) com a ficha do lead e as notas. */
export function LeadSidePanel({
  selected,
  conversation,
  open = true,
}: {
  selected: Selection | null;
  conversation: Conversation | null;
  open?: boolean;
}) {
  // Mantém os leads em dia mesmo quando a pessoa fica só na tela de conversas.
  const { sync, syncing } = useLeadSync();
  const send = useSendToPipeline();
  const stages = useStages();
  const { lead, isLoading } = useConversationLead(selected);

  if (!selected) return null;

  return (
    <aside
      id="inbox-lead-panel"
      aria-label="Ficha da conversa"
      className={cn("side hidden w-80 flex-none flex-col overflow-hidden border-l border-[var(--chat-border)] bg-[var(--chat-surface)] 2xl:w-[22rem]", open && "xl:flex")}
    >
      {isLoading || stages.isLoading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : conversation && isGroupConversation(conversation) ? (
        <div className="space-y-4 p-5 text-sm">
          <div className="flex items-center gap-3 border-b border-[var(--chat-border)] pb-4"><span className="grid size-11 flex-none place-items-center rounded-xl bg-[var(--inbox-selected)] text-primary"><UsersRound className="size-6" /></span><div className="min-w-0"><h2 className="truncate text-base font-semibold">{conversationDisplayName(conversation)}</h2><p className="text-xs text-muted-foreground">Grupo do WhatsApp</p></div></div>
          <p className="text-muted-foreground">Conversas de grupo não entram no pipeline de leads.</p>
        </div>
      ) : !lead && conversation?.platform === 'instagram' ? (
        <div className="space-y-3 p-4 text-sm">
          <p className="font-medium">Esta conversa do Instagram não está no pipeline</p>
          <p className="text-muted-foreground">
            O Direct não vira lead sozinho. Envie quando a pessoa merecer acompanhamento.
          </p>
          <Button size="sm" disabled={send.isPending} onClick={() => send.mutate(conversation)}>
            <UserPlus className={send.isPending ? 'animate-pulse' : undefined} /> Enviar para o pipeline
          </Button>
        </div>
      ) : !lead ? (
        <div className="space-y-3 p-4 text-sm">
          <p className="font-medium">Esta conversa ainda não é um lead</p>
          <p className="text-muted-foreground">
            Ela entra no pipeline na próxima sincronização, em até 1 minuto.
          </p>
          <Button size="sm" variant="outline" disabled={syncing} onClick={() => void sync()}>
            <RefreshCw className={syncing ? 'animate-spin' : undefined} /> Sincronizar agora
          </Button>
        </div>
      ) : (
        <SideBody key={lead.id} lead={lead} stages={stages.data ?? []} conversation={conversation} />
      )}
    </aside>
  );
}

function SideBody({
  lead,
  stages,
  conversation,
}: {
  lead: Lead;
  stages: PipelineStage[];
  conversation: Conversation | null;
}) {
  const { requestMove, dialog } = useStageMove(stages);
  const stage = stages.find((s) => s.id === lead.stage_id);
  const [tab, setTab] = useState('summary');
  const update = useUpdateLead();
  const { data: me } = useMe();
  const due = dueState(lead.next_action_at);
  const contact = leadContact(lead);
  const canShowValue = !!me && canViewResults(me);
  const isOpen = !stage || stage.kind === 'open';

  async function copyContact() {
    if (!contact) return;
    try {
      await navigator.clipboard.writeText(contact);
      toast.success('Contato copiado');
    } catch {
      toast.error('Não foi possível copiar o contato');
    }
  }

  return (
    <>
      <header className="flex-none space-y-3 border-b border-[var(--chat-border)] px-4 py-4">
        <h2 className="text-sm font-semibold tracking-tight">Perfil do lead</h2>
        <div className="flex items-center gap-3">
          <LeadAvatar lead={lead} className="size-12 flex-none" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-semibold tracking-tight">{lead.name || 'Sem nome'}</h3>
            <p className="truncate text-xs text-muted-foreground">{contact || 'Sem contato'}</p>
            {conversation && (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[var(--chat-input)] px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                <PlatformIcon platform={conversation.platform} className="size-3" /> {PLATFORM_LABELS[conversation.platform]}
              </span>
            )}
          </div>
        </div>
        {contact && <Button variant="outline" size="sm" className="w-full rounded-lg" onClick={() => void copyContact()}><Copy className="size-3.5" /> Copiar contato</Button>}
      </header>
      <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
        <TabsList className="h-11 w-full flex-none rounded-none border-b border-[var(--chat-border)] bg-[var(--chat-surface)] px-3 py-1">
          <TabsTrigger value="summary" className="text-xs data-[state=active]:bg-[var(--inbox-selected)] data-[state=active]:text-primary">Resumo</TabsTrigger>
          <TabsTrigger value="activity" className="text-xs data-[state=active]:bg-[var(--inbox-selected)] data-[state=active]:text-primary">Atividade</TabsTrigger>
          <TabsTrigger value="deal" className="text-xs data-[state=active]:bg-[var(--inbox-selected)] data-[state=active]:text-primary">Negócio</TabsTrigger>
        </TabsList>
        <TabsContent value="summary" forceMount className="min-h-0 space-y-3 overflow-y-auto bg-[var(--chat-canvas)] p-3 data-[state=inactive]:hidden">
          <StageOwnerFields lead={lead} stages={stages} onMoveStage={requestMove} />
          <TagsSection lead={lead} />
          {isOpen && (
            <section className="space-y-3 rounded-xl border border-[var(--inbox-selected-border)] bg-[var(--inbox-selected)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-primary" /> Próxima ação</h3>
                <button type="button" onClick={() => setTab('deal')} className="text-xs font-medium text-primary hover:underline">{lead.next_action ? 'Editar' : 'Definir'}</button>
              </div>
              {lead.next_action ? (
                <>
                  <p className="break-words text-sm font-medium">{lead.next_action}</p>
                  {lead.next_action_at && <p className={cn('text-xs text-muted-foreground', due && dueClass[due])}>{due === 'overdue' ? 'Atrasada · ' : ''}{formatDateTimePt(lead.next_action_at)}</p>}
                  <div className="flex justify-end"><Button variant="outline" size="sm" disabled={update.isPending} onClick={() => update.mutate({ id: lead.id, patch: { next_action: null, next_action_at: null } })}><Check className="size-3.5" /> Concluir</Button></div>
                </>
              ) : <p className="text-xs text-muted-foreground">Nenhuma ação planejada.</p>}
            </section>
          )}
          {canShowValue && (
            <section className="space-y-2 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3.5">
              <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Valor do negócio</h3><button type="button" className="text-xs text-primary hover:underline" onClick={() => setTab('deal')}>Editar</button></div>
              <p className="text-xl font-semibold tracking-tight tabular-nums">{lead.deal_value === null ? 'Não definido' : formatBRL(lead.deal_value)}</p>
            </section>
          )}
          <NotesSection lead={lead} />
        </TabsContent>
        <TabsContent value="activity" forceMount className="min-h-0 space-y-3 overflow-y-auto bg-[var(--chat-canvas)] p-3 data-[state=inactive]:hidden">
          <HistorySection lead={lead} stages={stages} />
        </TabsContent>
        {/* Preserve draft fields if the user changes tabs before saving. */}
        <TabsContent value="deal" forceMount className="min-h-0 space-y-3 overflow-y-auto bg-[var(--chat-canvas)] p-3 data-[state=inactive]:hidden">
          <DealSection lead={lead} stage={stage} />
          <FormAnswersSection lead={lead} />
          <OriginSection lead={lead} />
        </TabsContent>
      </Tabs>
      <footer className="flex-none border-t border-[var(--chat-border)] bg-[var(--chat-surface)] p-3.5">
        <Button asChild className="h-10 w-full rounded-lg bg-[var(--inbox-action-bg)] text-[var(--inbox-action-fg)] hover:opacity-90"><Link href="/pipeline"><KanbanSquare className="size-4" /> Abrir pipeline</Link></Button>
      </footer>
      {dialog}
    </>
  );
}

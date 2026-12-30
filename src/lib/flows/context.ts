import type { Pipeline, PipelineStage, Tag } from '@/lib/crm-types';
import { usableInFlow } from '@/lib/whatsapp/template-draft';
import type { Account, ZernioTemplate } from '@/lib/types';
import type { Names } from './blocks';
import type { FlowNode } from './types';
import type { FlowKnown } from './validate';

/** Um fluxo na lista, como o banco devolve em `flow_list`. */
export interface FlowListItem {
  id: string;
  name: string;
  live: boolean;
  dirty: boolean;
  updated_at: string;
  published_at: string | null;
  nodes: FlowNode[];
  started: number;
  leads: number;
  waiting: number;
}

export interface FlowParts {
  pipelines: Pick<Pipeline, 'id' | 'name'>[];
  stages: Pick<PipelineStage, 'id' | 'pipeline_id' | 'name' | 'kind' | 'position'>[];
  tags: Pick<Tag, 'id' | 'name'>[];
  flows: FlowListItem[];
  accounts: Account[];
  /** Sem nada: a lista ainda não carregou, e o modelo não é conferido. */
  templates?: ZernioTemplate[] | null;
  loadingAccounts?: boolean;
}

export const accountLabel = (a: { platform: string; username?: string; displayName?: string }): string =>
  a.platform === 'instagram' ? `Instagram · @${(a.username ?? a.displayName ?? '').replace(/^@/, '')}` : `WhatsApp · ${a.displayName || a.username || 'número oficial'}`;

/** O que existe no CRM para um fluxo usar, com os nomes e a conferência. A tela e o assistente (MCP) usam o mesmo. */
export function flowContextOf(p: FlowParts) {
  const open = p.stages.filter((s) => s.kind === 'open');
  const accounts = p.accounts.filter((a) => a.platform === 'instagram' || a.platform === 'whatsapp');
  const names: Names = {
    stage: (id) => {
      const s = open.find((x) => x.id === id);
      return s && `${p.pipelines.find((x) => x.id === s.pipeline_id)?.name ?? ''} › ${s.name}`;
    },
    tag: (id) => p.tags.find((t) => t.id === id)?.name,
    flow: (id) => p.flows.find((f) => f.id === id)?.name,
    account: (id) => {
      const a = accounts.find((x) => x._id === id);
      return a ? accountLabel(a) : p.loadingAccounts ? 'Carregando a conta…' : undefined;
    },
  };
  const known: FlowKnown = {
    stageIds: new Set(open.map((s) => s.id)),
    tagIds: new Set(p.tags.map((t) => t.id)),
    liveFlows: p.flows.filter((f) => f.live),
    accounts: accounts.map((a) => ({ id: a._id, platform: a.platform })),
    templates: p.templates ? new Set(p.templates.filter(usableInFlow).map((t) => `${t.name}:${t.language}`)) : undefined,
  };
  return { open, accounts, names, known };
}

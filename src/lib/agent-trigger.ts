import { phoneKey } from '@/lib/meta-capi';
import { buildPushPayload, senderPhone } from '@/lib/push';

/**
 * Teste do atendimento automático: uma mensagem de WhatsApp vinda do número de teste aciona uma
 * tarefa do Claude Code (gatilho de API). Sem as três variáveis, nada acontece.
 */
export interface AgentTriggerConfig {
  url: string;
  token: string;
  /** Único telefone que aciona o atendimento. */
  phone: string;
}

// O token só pode ir para a API da Anthropic.
const FIRE_URL = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/;

export function agentTriggerConfig(env: Record<string, string | undefined>): AgentTriggerConfig | null {
  const url = env.ROUTINE_URL?.trim() ?? '';
  const token = env.ROUTINE_TOKEN?.trim() ?? '';
  const phone = phoneKey(env.ROUTINE_TEST_PHONE ?? '');
  if (!FIRE_URL.test(url) || !token || !phone) return null;
  return { url, token, phone };
}

/** Só mensagem recebida de WhatsApp (mesma regra da notificação) e só do número de teste. */
export function shouldTriggerAgent(event: unknown, config: AgentTriggerConfig): boolean {
  return buildPushPayload(event) !== null && phoneKey(senderPhone(event)) === config.phone;
}

/** Aciona a tarefa. Falha aqui nunca pode derrubar o webhook (a notificação precisa sair). */
export async function fireAgent(config: AgentTriggerConfig): Promise<boolean> {
  try {
    const res = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'anthropic-beta': 'experimental-cc-routine-2026-04-01',
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error('Atendimento automático: a tarefa respondeu', res.status);
    return res.ok;
  } catch (error) {
    console.error('Atendimento automático: falha ao acionar a tarefa', error instanceof Error ? error.name : error);
    return false;
  }
}

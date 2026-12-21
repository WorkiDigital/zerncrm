import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Chaves do assistente (MCP), definidas pelo administrador em Integrações → Assistente (MCP).
 * Ficam em `mcp_settings` (uma linha só). Não dão poder a ninguém: só limitam o assistente,
 * que continua preso ao que a pessoa logada pode fazer.
 */
export interface McpSettings {
  /** Chave geral: desligada, nenhuma ferramenta responde. */
  enabled: boolean;
  /** Ferramentas que alteram dados (já considera a chave geral). */
  allow_write: boolean;
  /** Enviar mensagem a leads (já considera a chave geral). Nasce desligada. */
  allow_send: boolean;
  /** Falso quando não deu para ler as chaves (aí tudo conta como desligado). */
  loaded: boolean;
}

export const MCP_OFF_MESSAGE =
  'O assistente do Zerncrm está desligado. Um administrador liga em Integrações → Assistente (MCP).';

/** Na dúvida (tabela fora do ar, linha faltando, valor estranho) fica tudo desligado. */
export async function loadMcpSettings(db: SupabaseClient): Promise<McpSettings> {
  const { data, error } = await db.from('mcp_settings').select('enabled, allow_write, allow_send').maybeSingle();
  const row = data as { enabled?: unknown; allow_write?: unknown; allow_send?: unknown } | null;
  if (error || !row) return { enabled: false, allow_write: false, allow_send: false, loaded: false };
  const enabled = row.enabled === true;
  return {
    enabled,
    allow_write: enabled && row.allow_write === true,
    allow_send: enabled && row.allow_send === true,
    loaded: true,
  };
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { McpSwitches } from '@/lib/mcp/catalog';
import { createClient } from '@/lib/supabase/client';

export const mcpKeys = {
  settings: ['crm', 'mcp', 'settings'] as const,
  grants: ['crm', 'mcp', 'grants'] as const,
};

export interface McpGrant {
  clientId: string;
  name: string;
  /** Site do aplicativo, quando ele informa. */
  host: string | null;
  grantedAt: string;
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** Chaves do assistente. Todos os aprovados leem; só o administrador altera (regra do banco). */
export function useMcpSettings(enabled = true) {
  return useQuery({
    queryKey: mcpKeys.settings,
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<McpSwitches> => {
      const { data, error } = await createClient()
        .from('mcp_settings')
        .select('enabled, allow_write, allow_send')
        .maybeSingle();
      if (error) throw new Error('Não foi possível ler as chaves do assistente.');
      if (!data) throw new Error('As chaves do assistente ainda não existem no banco.');
      return { enabled: data.enabled === true, allow_write: data.allow_write === true, allow_send: data.allow_send === true };
    },
  });
}

export function useSaveMcpSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<McpSwitches>): Promise<McpSwitches> => {
      const supabase = createClient();
      const { data: userData } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from('mcp_settings')
        .update({ ...patch, updated_at: new Date().toISOString(), updated_by: userData.user?.id ?? null })
        .eq('id', true)
        .select('enabled, allow_write, allow_send');
      if (error) throw new Error('Não foi possível salvar.');
      // A regra do banco não devolve erro para quem não é administrador: só não altera nada.
      const row = data?.[0];
      if (!row) throw new Error('Só o administrador pode mudar estas chaves.');
      return { enabled: row.enabled === true, allow_write: row.allow_write === true, allow_send: row.allow_send === true };
    },
    onSuccess: (saved) => qc.setQueryData(mcpKeys.settings, saved),
    onError: () => void qc.invalidateQueries({ queryKey: mcpKeys.settings }),
  });
}

/** Aplicativos que a pessoa logada autorizou a entrar com o login dela. Cada um vê só os seus. */
export function useMcpGrants(enabled = true) {
  return useQuery({
    queryKey: mcpKeys.grants,
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<McpGrant[]> => {
      const { data, error } = await createClient().auth.oauth.listGrants();
      if (error) throw new Error('Não foi possível listar os aplicativos conectados.');
      return (data ?? []).map((g) => ({
        clientId: g.client.id,
        name: g.client.name || 'Aplicativo sem nome',
        host: hostOf(g.client.uri),
        grantedAt: g.granted_at,
      }));
    },
  });
}

export function useRevokeMcpGrant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clientId: string) => {
      const { error } = await createClient().auth.oauth.revokeGrant({ clientId });
      if (error) throw new Error('Não foi possível desconectar o aplicativo.');
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: mcpKeys.grants }),
  });
}

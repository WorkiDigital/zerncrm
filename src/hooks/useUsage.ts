'use client';

import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, pollInterval } from '@/lib/api-client';
import { createClient } from '@/lib/supabase/client';
import {
  overage,
  perLeadAverage,
  projectMonth,
  totalSent,
  usageLevel,
  usagePct,
  type UsageMonth,
  type UsageSettings,
} from '@/lib/usage';

export const usageKey = ['crm', 'usage'] as const;
const USAGE_REFRESH_MS = 30_000;

/** Consumo do mês (mensagens enviadas e recebidas) lido do livro-caixa. */
export function useUsage() {
  return useQuery({
    queryKey: usageKey,
    refetchInterval: () => pollInterval(USAGE_REFRESH_MS),
    queryFn: async (): Promise<UsageMonth> => {
      const { data, error } = await createClient().rpc('usage_month');
      if (error) throw new Error(error.message);
      const u = data as UsageMonth;
      return {
        ...u,
        settings: { ...u.settings, overage_usd_per_message: Number(u.settings.overage_usd_per_message) },
      };
    },
  });
}

/** Números derivados que o menu, a barra e o painel usam. */
export function useUsageSummary() {
  const { data } = useUsage();
  return useMemo(() => {
    if (!data) return null;
    const total = totalSent(data);
    return {
      usage: data,
      total,
      pct: usagePct(total, data.settings.monthly_allowance),
      level: usageLevel(total, data.settings),
      over: overage(total, data.settings),
      projected: projectMonth(data),
      perLead: perLeadAverage(data),
    };
  }, [data]);
}

export interface UsageSyncResult {
  leads: number;
  seen: number;
  pending: number;
}

let syncInFlight: Promise<UsageSyncResult> | null = null;

function postUsageSync(): Promise<UsageSyncResult> {
  syncInFlight ??= apiFetch<UsageSyncResult>('/api/usage/sync', { method: 'POST' }).finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}

/** Lê da Zernio as mensagens do mês que o CRM ainda não viu (recebidas e envios feitos fora daqui). */
export function useUsageSync() {
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);

  const sync = useCallback(
    async (opts?: { silent?: boolean }) => {
      setSyncing(true);
      try {
        const result = await postUsageSync();
        await queryClient.invalidateQueries({ queryKey: usageKey });
        if (!opts?.silent) {
          toast.success(
            result.pending > 0
              ? `Contador atualizado. Faltam ${result.pending} conversa(s): clique de novo.`
              : 'Contador atualizado',
          );
        }
      } catch (err) {
        if (!opts?.silent) toast.error(err instanceof Error ? err.message : 'Falha ao sincronizar');
      } finally {
        setSyncing(false);
      }
    },
    [queryClient],
  );

  return { sync, syncing };
}

/** Edição (somente admin) das configurações e do ajuste manual do mês. */
export function useUsageActions() {
  const queryClient = useQueryClient();
  const done = () => queryClient.invalidateQueries({ queryKey: usageKey });

  const saveSettings = useMutation({
    mutationFn: async (patch: Partial<UsageSettings>) => {
      const { error } = await createClient()
        .from('usage_settings')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', true);
      if (error) throw new Error(error.message);
    },
    onSuccess: done,
  });

  const saveAdjustment = useMutation({
    mutationFn: async (v: { month: string; delta: number; note: string }) => {
      const supabase = createClient();
      if (v.delta === 0) {
        const { error } = await supabase.from('usage_adjustments').delete().eq('month', v.month);
        if (error) throw new Error(error.message);
        return;
      }
      const { error } = await supabase
        .from('usage_adjustments')
        .upsert(
          { month: v.month, delta: v.delta, note: v.note.trim() || null, updated_at: new Date().toISOString() },
          { onConflict: 'month' },
        );
      if (error) throw new Error(error.message);
    },
    onSuccess: done,
  });

  return { saveSettings, saveAdjustment };
}

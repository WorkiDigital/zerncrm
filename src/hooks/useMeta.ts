'use client';

import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, pollInterval } from '@/lib/api-client';
import { crmKeys } from '@/hooks/useCrm';
import type { MetaChannel, MetaEventName, MetaSettings } from '@/lib/meta-capi';
import { createClient } from '@/lib/supabase/client';

export const metaKeys = {
  settings: ['crm', 'meta', 'settings'] as const,
  overview: ['crm', 'meta', 'overview'] as const,
  forms: ['crm', 'meta', 'forms'] as const,
};

export interface MetaForm {
  id: string;
  name: string;
  status: string;
  leadsCount: number;
  createdTime: string | null;
}

export interface MetaOverview {
  ad_leads: number;
  matched: number;
  /** Leads com clique de anúncio de WhatsApp (ctwa_clid), nos últimos 30 dias. */
  ctwa: number;
  events: {
    event: MetaEventName;
    test: boolean;
    status: 'pending' | 'sent' | 'failed' | 'expired' | 'skipped';
    channel: MetaChannel;
    n: number;
  }[];
  last_sent_at: string | null;
  purchases_without_value: number;
  recent_errors: { event: MetaEventName; error: string | null; at: string; test: boolean; channel: MetaChannel }[];
  last_match_at: string | null;
}

export interface MetaSyncResult {
  skipped?: 'disabled';
  test?: boolean;
  matched?: number;
  queued?: number;
  sent?: number;
  failed?: number;
  retry?: number;
  expired?: number;
  /** Caminho do WhatsApp (ctwa_clid), quando ligado. */
  whatsapp?: { test: boolean; queued: number; sent: number; failed: number; retry: number; expired: number; skipped?: number };
}

/**
 * Configuração da integração (todos os aprovados leem; só o administrador altera).
 * `enabled` evita pedir antes do login e da aprovação: sem sessão o banco devolve zero linhas
 * e o `.single()` responde 406.
 */
export function useMetaSettings(enabled = true) {
  return useQuery({
    queryKey: metaKeys.settings,
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<MetaSettings> => {
      const { data, error } = await createClient().from('meta_settings').select('*').eq('id', true).single();
      if (error) throw new Error(error.message);
      return data as MetaSettings;
    },
  });
}

/** Saúde: cobertura de Lead ID e situação dos envios. */
export function useMetaOverview(enabled = true) {
  return useQuery({
    queryKey: metaKeys.overview,
    enabled,
    refetchInterval: () => pollInterval(30_000),
    queryFn: async (): Promise<MetaOverview> => {
      const { data, error } = await createClient().rpc('meta_overview');
      if (error) throw new Error(error.message);
      return data as MetaOverview;
    },
  });
}

export interface LeadMetaEvent {
  id: number;
  event_name: MetaEventName;
  channel: MetaChannel;
  status: 'pending' | 'sent' | 'failed' | 'expired' | 'skipped';
  is_test: boolean;
  sent_at: string | null;
  event_time: string;
  error: string | null;
}

/** Eventos que o CRM mandou (ou vai mandar) à Meta para um lead, um por caminho e evento. */
export function useLeadMetaEvents(leadId: string) {
  return useQuery({
    queryKey: [...metaKeys.overview, 'lead', leadId] as const,
    staleTime: 30_000,
    queryFn: async (): Promise<LeadMetaEvent[]> => {
      const { data, error } = await createClient()
        .from('meta_events')
        .select('id, event_name, channel, status, is_test, sent_at, event_time, error')
        .eq('lead_id', leadId)
        .order('event_time', { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as LeadMetaEvent[];
    },
  });
}

/** Formulários da página da Meta (lista da Zernio). */
export function useMetaForms(enabled = true) {
  return useQuery({
    queryKey: metaKeys.forms,
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<MetaForm[]> => (await apiFetch<{ forms: MetaForm[] }>('/api/meta/forms')).forms,
  });
}

let inFlight: Promise<MetaSyncResult> | null = null;

function postMetaSync(): Promise<MetaSyncResult> {
  inFlight ??= apiFetch<MetaSyncResult>('/api/meta/sync', { method: 'POST' }).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** Acha o Lead ID, põe na fila e envia à Meta (a rota não faz nada com a integração desligada). */
export function useMetaSync() {
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);

  const sync = useCallback(
    async (opts?: { silent?: boolean }) => {
      setSyncing(true);
      try {
        const r = await postMetaSync();
        await queryClient.invalidateQueries({ queryKey: metaKeys.overview });
        if (!opts?.silent) {
          if (r.skipped) toast.message('A integração está desligada');
          else {
            const wa = r.whatsapp;
            const parts = [
              r.matched ? `${r.matched} lead(s) ligado(s) à Meta` : null,
              r.sent ? `${r.sent} evento(s) ${r.test ? 'de teste ' : ''}enviado(s)` : null,
              r.failed ? `${r.failed} com erro` : null,
              wa?.sent ? `${wa.sent} evento(s) de WhatsApp ${wa.test ? 'de teste ' : ''}enviado(s)` : null,
              wa?.failed ? `${wa.failed} de WhatsApp com erro` : null,
            ].filter(Boolean);
            toast.success(parts.length > 0 ? parts.join(' · ') : 'Tudo em dia, nada novo para enviar');
          }
        }
      } catch (err) {
        if (!opts?.silent) toast.error(err instanceof Error ? err.message : 'Falha ao sincronizar com a Meta');
      } finally {
        setSyncing(false);
      }
    },
    [queryClient],
  );

  return { sync, syncing };
}

/** Alterações (somente administrador; o banco confere). */
export function useMetaActions() {
  const queryClient = useQueryClient();
  const refreshSettings = () => queryClient.invalidateQueries({ queryKey: metaKeys.settings });

  const saveSettings = useMutation({
    mutationFn: async (patch: Partial<
        Pick<
          MetaSettings,
          'enabled' | 'test_code' | 'lead_event_source' | 'currency' | 'import_form_ids' | 'whatsapp_enabled' | 'whatsapp_test_code'
        >
      >) => {
      const { error } = await createClient()
        .from('meta_settings')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', true);
      if (error) throw new Error(error.message);
    },
    onSuccess: refreshSettings,
  });

  const setStageEvent = useMutation({
    mutationFn: async (v: { stageId: string; channel: MetaChannel; event: MetaEventName | null }) => {
      const column = v.channel === 'whatsapp' ? 'meta_event_whatsapp' : 'meta_event';
      const { error } = await createClient().from('pipeline_stages').update({ [column]: v.event }).eq('id', v.stageId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: crmKeys.stages }),
  });

  /** Devolve à fila os eventos que deram erro, para tentar de novo. */
  const retryFailed = useMutation({
    mutationFn: async () => {
      const { error } = await createClient()
        .from('meta_events')
        .update({ status: 'pending', attempts: 0, error: null, updated_at: new Date().toISOString() })
        .eq('status', 'failed');
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: metaKeys.overview }),
  });

  return { saveSettings, setStageEvent, retryFailed };
}

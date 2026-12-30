'use client';

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAccounts } from '@/hooks/useAccounts';
import { apiFetch } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { createClient } from '@/lib/supabase/client';
import type { ZernioTemplate } from '@/lib/types';
import { readDraft, type TemplateDraft } from '@/lib/whatsapp/template-draft';

export interface SavedDraft {
  id: string;
  draft: TemplateDraft;
  updated_at: string;
}

const DRAFTS = ['whatsapp-template-drafts'] as const;
const message = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** Modelos da conta de WhatsApp, com a situação que a Meta informa. */
export function useTemplates(enabled = true) {
  const { accounts, isLoading } = useAccounts();
  const accountId = accounts.find((a) => a.platform === 'whatsapp')?._id ?? '';
  const query = useQuery({
    queryKey: queryKeys.templates(accountId),
    enabled: enabled && !!accountId,
    staleTime: 60_000,
    queryFn: () => apiFetch<{ templates?: ZernioTemplate[]; data?: ZernioTemplate[] }>(`/api/whatsapp/templates?accountId=${encodeURIComponent(accountId)}`),
  });
  const templates = useMemo(() => (query.data ? (query.data.templates ?? query.data.data ?? []) : null), [query.data]);
  return { accountId, noAccount: !isLoading && !accountId, templates, isLoading: isLoading || query.isLoading, isError: query.isError, refetch: query.refetch, isFetching: query.isFetching };
}

export function useTemplateDrafts() {
  return useQuery({
    queryKey: DRAFTS,
    staleTime: 30_000,
    queryFn: async (): Promise<SavedDraft[]> => {
      const { data, error } = await createClient().from('whatsapp_template_drafts').select('id, data, updated_at').order('updated_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).flatMap((r) => {
        const draft = readDraft(r.data);
        return draft ? [{ id: r.id as string, draft, updated_at: r.updated_at as string }] : [];
      });
    },
  });
}

export function useTemplateActions(accountId: string) {
  const queryClient = useQueryClient();
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: DRAFTS }), queryClient.invalidateQueries({ queryKey: queryKeys.templates(accountId) })]);

  const save = useMutation({
    mutationFn: async (v: { id?: string; draft: TemplateDraft }) => {
      const db = createClient().from('whatsapp_template_drafts');
      const row = { data: v.draft, updated_at: new Date().toISOString() };
      const { error } = v.id ? await db.update(row).eq('id', v.id) : await db.insert(row);
      if (error) throw new Error(error.message);
    },
    onSuccess: refresh,
    onError: (err) => toast.error(message(err, 'Não foi possível salvar o rascunho')),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await createClient().from('whatsapp_template_drafts').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: refresh,
    onError: (err) => toast.error(message(err, 'Não foi possível excluir o rascunho')),
  });
  const submit = useMutation({
    mutationFn: async (v: { id?: string; draft: TemplateDraft }) => {
      await apiFetch('/api/whatsapp/templates', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountId, draft: v.draft }) });
      // Já está com a Meta: se o rascunho não sair daqui, só sobra um repetido na lista.
      if (v.id) await createClient().from('whatsapp_template_drafts').delete().eq('id', v.id);
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Enviado para a análise da Meta');
    },
    onError: (err) => toast.error(message(err, 'A Meta não recebeu o modelo')),
  });
  return { save, remove, submit };
}

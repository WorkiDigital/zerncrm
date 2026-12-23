'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { SavedReply } from '@/lib/crm-types';

const savedRepliesKey = ['crm', 'saved-replies'] as const;

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

/** Respostas salvas (atalhos de texto por "/") usadas no composer. */
export function useSavedReplies() {
  return useQuery({
    queryKey: savedRepliesKey,
    staleTime: 60_000,
    queryFn: async (): Promise<SavedReply[]> => {
      const { data, error } = await createClient()
        .from('saved_replies')
        .select('*')
        .order('title');
      fail(error);
      return (data ?? []) as SavedReply[];
    },
  });
}

export function useCreateSavedReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title: string; content: string; shortcut: string | null }) => {
      const supabase = createClient();
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('Sessão expirada. Entre de novo.');
      const { error } = await supabase.from('saved_replies').insert({
        title: input.title.trim(),
        content: input.content.trim(),
        shortcut: input.shortcut?.trim() || null,
        created_by: userData.user.id,
      });
      fail(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: savedRepliesKey }),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Não foi possível salvar'),
  });
}

export function useUpdateSavedReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; title: string; content: string; shortcut: string | null }) => {
      const { error } = await createClient()
        .from('saved_replies')
        .update({
          title: input.title.trim(),
          content: input.content.trim(),
          shortcut: input.shortcut?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.id);
      fail(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: savedRepliesKey }),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Não foi possível salvar'),
  });
}

export function useDeleteSavedReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await createClient().from('saved_replies').delete().eq('id', id);
      fail(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: savedRepliesKey }),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Não foi possível apagar'),
  });
}

'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { crmKeys, SYNC_INTERVAL_MS, useLeadSync, useMe } from '@/hooks/useCrm';
import { conversationsSignature } from '@/lib/live';
import { createClient } from '@/lib/supabase/client';
import type { Conversation } from '@/lib/types';

const MIN_GAP_MS = 8_000;
const TABLES = ['leads', 'lead_events', 'lead_notes', 'pipeline_stages', 'tags', 'lead_tags'] as const;

/**
 * Keeps the whole app live for an approved user:
 * - database changes (the team moving leads, notes, stages) arrive instantly;
 * - new WhatsApp messages trigger a lead sync as soon as the inbox sees them;
 * - a light sync still runs every 30 s and when the tab comes back to the foreground.
 */
export function LiveUpdates() {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { sync } = useLeadSync();
  const enabled = !!me?.approved;
  const lastRun = useRef(0);
  const syncRef = useRef(sync);
  syncRef.current = sync;

  // Rate-limited sync entry point shared by every trigger below.
  const request = useRef(() => {
    const now = Date.now();
    if (now - lastRun.current < MIN_GAP_MS) return;
    lastRun.current = now;
    void syncRef.current({ silent: true });
  });

  useEffect(() => {
    if (!enabled) return;
    request.current();
    const id = setInterval(() => {
      if (!document.hidden) request.current();
    }, SYNC_INTERVAL_MS);
    const onVisible = () => {
      if (!document.hidden) request.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  // The inbox list polls every 10 s: a change there means a message arrived.
  useEffect(() => {
    if (!enabled) return;
    let previous: string | undefined;
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      if (event.query.queryKey[0] !== 'conversations') return;
      const list = (event.query.state.data as { conversations?: Conversation[] } | undefined)
        ?.conversations;
      if (!list) return;
      const signature = conversationsSignature(list);
      if (previous !== undefined && signature !== previous) request.current();
      previous = signature;
    });
  }, [enabled, queryClient]);

  // Database changes pushed by Supabase Realtime (row access rules still apply).
  useEffect(() => {
    if (!enabled) return;
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: crmKeys.leads });
        void queryClient.invalidateQueries({ queryKey: crmKeys.stages });
        void queryClient.invalidateQueries({ queryKey: ['crm', 'events'] });
        void queryClient.invalidateQueries({ queryKey: ['crm', 'notes'] });
        void queryClient.invalidateQueries({ queryKey: crmKeys.tags });
        void queryClient.invalidateQueries({ queryKey: crmKeys.leadTags });
        void queryClient.invalidateQueries({ queryKey: ['crm', 'metrics'] });
      }, 300);
    };
    let channel = supabase.channel('crm-live');
    for (const table of TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    }
    channel.subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [enabled, queryClient]);

  return null;
}

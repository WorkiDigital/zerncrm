import type { createClient } from '@/lib/supabase/server';

/** Instâncias marcadas para não mostrar grupos. Falha na consulta mantém os grupos visíveis. */
export async function hiddenGroupSessions(db: Awaited<ReturnType<typeof createClient>>): Promise<Set<string>> {
  const { data } = await db.from('openwa_instances').select('session_id').eq('show_groups', false);
  return new Set((data ?? []).map((row) => row.session_id as string));
}

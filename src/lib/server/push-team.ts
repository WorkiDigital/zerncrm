import type { SupabaseClient } from '@supabase/supabase-js';
import type { PushPayload } from '@/lib/push';
import { pushConfigured, sendPush, type PushTarget } from '@/lib/server/push';

/** Envia para os aparelhos da equipe que veem este canal e apaga os que morreram. Null: não deu para ler os aparelhos. */
export async function pushToTeam(
  db: SupabaseClient,
  token: string,
  payload: PushPayload,
  platform: 'whatsapp' | 'instagram' = 'whatsapp',
): Promise<{ sent: number; removed: number; failed: number } | null> {
  const none = { sent: 0, removed: 0, failed: 0 };
  if (!pushConfigured()) return none;
  // Mensagem recebida é atividade nova: quem foi excluído e escreveu de novo volta ao CRM, então avisa.
  const { data, error } = await db.rpc('push_webhook_targets', { p_token: token, ...(platform === 'instagram' ? { p_platform: platform } : {}) });
  if (error) return null;
  const targets = (data ?? []) as PushTarget[];
  if (!targets.length) return none;
  const result = await sendPush(targets, payload);
  if (result.gone.length) {
    await db.rpc('push_webhook_prune', { p_token: token, p_endpoints: result.gone });
  }
  return { sent: result.sent, removed: result.gone.length, failed: result.failed };
}

import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { agentTriggerConfig, fireAgent, shouldTriggerAgent } from '@/lib/agent-trigger';
import { buildPushPayload, verifyZernioSignature } from '@/lib/push';
import { pushConfigured, sendPush, type PushTarget } from '@/lib/server/push';
import { supabaseEnv } from '@/lib/supabase/env';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Receptor dos avisos da Zernio. Sem sessão de usuário: a prova de que veio da Zernio é a assinatura
 * do corpo (X-Zernio-Signature). Mensagem recebida de WhatsApp vira notificação para todos os
 * aparelhos cadastrados; os endereços que o serviço de push disser que morreram são apagados.
 */
export async function POST(req: Request) {
  const secret = process.env.ZERNIO_WEBHOOK_SECRET;
  const token = process.env.PUSH_WEBHOOK_TOKEN;
  const env = supabaseEnv();
  if (!secret || !token || !env || !pushConfigured()) {
    return NextResponse.json({ error: 'Webhook não configurado.' }, { status: 503 });
  }

  const raw = await req.text();
  if (!verifyZernioSignature(raw, req.headers.get('x-zernio-signature'), secret)) {
    return NextResponse.json({ error: 'Assinatura inválida.' }, { status: 401 });
  }

  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Corpo inválido.' }, { status: 400 });
  }

  // Teste do atendimento automático (desligado sem as variáveis ROUTINE_*).
  const agent = agentTriggerConfig(process.env);
  if (agent && shouldTriggerAgent(event, agent)) await fireAgent(agent);

  const payload = buildPushPayload(event);
  if (!payload) return NextResponse.json({ ok: true, ignored: true });

  // Sem sessão: usa a chave pública do Supabase e as funções que conferem o segredo no banco.
  const db = createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
  // Mensagem recebida é atividade nova: quem foi excluído e escreveu de novo volta ao CRM, então avisa.

  const { data, error } = await db.rpc('push_webhook_targets', { p_token: token });
  if (error) return NextResponse.json({ error: 'Não foi possível ler os aparelhos.' }, { status: 500 });
  const targets = (data ?? []) as PushTarget[];
  if (!targets.length) return NextResponse.json({ ok: true, sent: 0 });

  const result = await sendPush(targets, payload);
  if (result.gone.length) {
    await db.rpc('push_webhook_prune', { p_token: token, p_endpoints: result.gone });
  }
  return NextResponse.json({ ok: true, sent: result.sent, removed: result.gone.length, failed: result.failed });
}

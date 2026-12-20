import { NextResponse } from 'next/server';
import { pushConfigured, sendPush } from '@/lib/server/push';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Manda uma notificação de teste só para os aparelhos de quem pediu. */
export async function POST() {
  if (!pushConfigured()) {
    return NextResponse.json({ error: 'Notificações não configuradas no servidor.' }, { status: 503 });
  }
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: 'Sessão expirada.' }, { status: 401 });

  const { data, error } = await supabase.from('push_subscriptions').select('endpoint, p256dh, auth');
  if (error) return NextResponse.json({ error: 'Não foi possível ler seus aparelhos.' }, { status: 500 });
  if (!data?.length) {
    return NextResponse.json({ error: 'Nenhum aparelho com notificações ligadas.' }, { status: 409 });
  }

  const result = await sendPush(data, {
    title: 'Zerncrm',
    body: 'Notificações funcionando neste aparelho ✅',
    tag: 'zerncrm:teste',
    url: '/',
    force: true,
  });
  if (result.gone.length) await supabase.from('push_subscriptions').delete().in('endpoint', result.gone);
  return NextResponse.json({ sent: result.sent, removed: result.gone.length, failed: result.failed });
}

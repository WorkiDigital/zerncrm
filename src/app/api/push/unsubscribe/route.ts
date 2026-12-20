import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Desliga as notificações deste aparelho. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== 'string') {
    return NextResponse.json({ error: 'Aparelho inválido.' }, { status: 400 });
  }
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: 'Sessão expirada.' }, { status: 401 });
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', body.endpoint);
  if (error) return NextResponse.json({ error: 'Não foi possível desligar.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}

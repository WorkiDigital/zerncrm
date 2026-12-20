import { NextResponse } from 'next/server';
import { pushConfigured, vapidPublicKey } from '@/lib/server/push';

export const dynamic = 'force-dynamic';

/** Chave pública das notificações (não é segredo). 503 enquanto o servidor não estiver configurado. */
export async function GET() {
  const publicKey = vapidPublicKey();
  if (!publicKey || !pushConfigured()) {
    return NextResponse.json({ error: 'Notificações não configuradas no servidor.' }, { status: 503 });
  }
  return NextResponse.json({ publicKey });
}

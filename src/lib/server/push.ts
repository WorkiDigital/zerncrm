import webpush from 'web-push';
import type { PushPayload } from '@/lib/push';

/** Um aparelho/navegador com notificações ligadas. */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || null;
}

/** Configurado quando existem as duas chaves VAPID e o contato. */
export function pushConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let configured = false;
function configure() {
  if (configured) return;
  const subject = process.env.VAPID_SUBJECT || 'mailto:contato@example.com';
  webpush.setVapidDetails(subject, process.env.VAPID_PUBLIC_KEY ?? '', process.env.VAPID_PRIVATE_KEY ?? '');
  configured = true;
}

export interface SendResult {
  sent: number;
  /** Endereços que o serviço de push disse que não existem mais (404/410): devem ser apagados. */
  gone: string[];
  failed: number;
}

/** Envia a notificação para cada aparelho, em paralelo. Nunca lança por causa de um aparelho. */
export async function sendPush(targets: PushTarget[], payload: PushPayload): Promise<SendResult> {
  configure();
  const body = JSON.stringify(payload);
  const out: SendResult = { sent: 0, gone: [], failed: 0 };
  await Promise.all(
    targets.map(async (t) => {
      try {
        await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body, {
          TTL: 3600,
          urgency: 'high',
          timeout: 8000,
        });
        out.sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) out.gone.push(t.endpoint);
        else out.failed += 1;
      }
    }),
  );
  return out;
}

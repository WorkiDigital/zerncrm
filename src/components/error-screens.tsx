'use client';

import { useEffect, useState } from 'react';
import { Inbox, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRateLimitState, type ApiError } from '@/lib/api-client';

/**
 * Map an API failure to the full-screen state it should render. The addon
 * screen is gated on the stable code, not bare 403 (a 403 can also mean a
 * permission/ownership problem that the generic error path should handle).
 */
export function classifyApiError(error: ApiError | null): 'setup' | 'addon' | null {
  if (!error) return null;
  if (error.code === 'INBOX_REQUIRED') return 'addon';
  if (error.status === 401 || error.code === 'missing_api_key') return 'setup';
  return null;
}

function FullScreenCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--chat-canvas)] p-6">
      <div className="w-full max-w-md rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-8 shadow-sm">
        {children}
      </div>
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-[var(--chat-input)] px-1.5 py-0.5 font-mono text-[0.8125rem] text-foreground">
      {children}
    </code>
  );
}

export function SetupScreen() {
  return (
    <FullScreenCard>
      <div className="mb-6 flex items-center gap-2.5">
        <KeyRound className="size-5 text-primary" />
        <span className="text-sm font-medium text-muted-foreground">Zerncrm</span>
      </div>
      <h1 className="text-xl font-semibold tracking-tight">Adicione a chave de API do Zernio</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        O app conversa com a API do Zernio e precisa de uma chave para carregar as conversas.
      </p>
      <ol className="mt-6 space-y-4 text-sm">
        <li className="flex gap-3">
          <span className="flex size-5 flex-none items-center justify-center rounded-full bg-[var(--chat-input)] text-xs font-medium">
            1
          </span>
          <span>
            Pegue uma chave de API no{' '}
            <a
              href="https://zernio.com"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              painel do Zernio
            </a>
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex size-5 flex-none items-center justify-center rounded-full bg-[var(--chat-input)] text-xs font-medium">
            2
          </span>
          <span className="min-w-0">
            Defina <Code>ZERNIO_API_KEY</Code> nas variáveis de ambiente da Vercel
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex size-5 flex-none items-center justify-center rounded-full bg-[var(--chat-input)] text-xs font-medium">
            3
          </span>
          <span>Faça um novo deploy (Redeploy)</span>
        </li>
      </ol>
    </FullScreenCard>
  );
}

export function InboxAddonScreen({ trialAvailable }: { trialAvailable?: boolean }) {
  return (
    <FullScreenCard>
      <div className="mb-6 flex items-center gap-2.5">
        <Inbox className="size-5 text-primary" />
        <span className="text-sm font-medium text-muted-foreground">Zerncrm</span>
      </div>
      <h1 className="text-xl font-semibold tracking-tight">
        Sua conta do Zernio precisa do add-on Inbox
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ler e enviar mensagens exige o add-on Inbox no seu plano do Zernio.
        {trialAvailable
          ? ' Há um teste grátis disponível: ative no painel e recarregue esta página.'
          : ' Ative no painel e recarregue esta página.'}
      </p>
      <Button asChild className="mt-6 w-full">
        <a href="https://zernio.com" target="_blank" rel="noreferrer">
          Abrir painel do Zernio
        </a>
      </Button>
    </FullScreenCard>
  );
}

export function RateLimitBanner() {
  const { paused, pausedUntil } = useRateLimitState();
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (!paused) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((pausedUntil - Date.now()) / 1000)));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [paused, pausedUntil]);

  if (!paused) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-[var(--chat-border)] bg-[var(--chat-warning-bg)] px-4 py-1.5 text-xs font-medium text-[var(--chat-warning-fg)]"
    >
      Limite de requisições da API atingido. A atualização automática está pausada e volta em {secondsLeft}s
    </div>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, QrCode, RefreshCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useMe } from '@/hooks/useCrm';
import { cn } from '@/lib/utils';

interface SessionResponse {
  configured: boolean;
  status?: 'created' | 'initializing' | 'qr_ready' | 'authenticating' | 'ready' | 'disconnected' | 'action_required' | 'failed' | 'not_found';
  phone?: string | null;
  pushName?: string | null;
  lastError?: string | null;
  qr?: string | null;
  error?: string;
}

const STATUS_LABEL: Record<NonNullable<SessionResponse['status']>, string> = {
  created: 'Criada, aguardando conectar',
  initializing: 'Preparando…',
  qr_ready: 'Aguardando leitura do QR',
  authenticating: 'Conectando…',
  ready: 'Conectado',
  disconnected: 'Desconectado',
  action_required: 'Precisa de atenção',
  failed: 'Falhou',
  not_found: 'Sessão não existe mais',
};

const POLL_FAST_MS = 3000;
const POLL_SLOW_MS = 15000;

/** Integrações: canal WhatsApp Business (não oficial, QR code, via OpenWA). */
export function WhatsAppBusinessPanel() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';

  const [data, setData] = useState<SessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/openwa/session', { cache: 'no-store' });
      const json = (await res.json()) as SessionResponse;
      setData(json);
      return json;
    } catch {
      setData({ configured: true, error: 'Falha ao consultar o WhatsApp Business.' });
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;

    async function tick() {
      const json = await refresh();
      if (cancelled) return;
      const fast = json?.status === 'qr_ready' || json?.status === 'initializing' || json?.status === 'authenticating';
      timer.current = setTimeout(tick, fast ? POLL_FAST_MS : POLL_SLOW_MS);
    }
    void tick();

    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [isAdmin, refresh]);

  if (!isAdmin) return null;

  async function action(kind: 'start' | 'logout' | 'delete') {
    setBusy(true);
    try {
      const res = await fetch('/api/openwa/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: kind }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Algo deu errado');
      if (kind === 'start') toast.success('Pedido um QR novo. Escaneie assim que aparecer.');
      if (kind === 'logout') toast.success('WhatsApp Business desconectado.');
      if (kind === 'delete') toast.success('Sessão apagada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Algo deu errado');
    } finally {
      setBusy(false);
      setConfirmDelete(false);
      await refresh();
    }
  }

  if (loading) {
    return (
      <section className="mt-8">
        <h2 className="text-sm font-semibold">WhatsApp Business (não oficial)</h2>
        <div className="mt-3 h-20 animate-pulse rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)]" />
      </section>
    );
  }

  if (!data?.configured) {
    return (
      <section className="mt-8">
        <h2 className="text-sm font-semibold">WhatsApp Business (não oficial)</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Canal pelo WhatsApp Web (QR code), separado do WhatsApp oficial. Ainda não configurado — faltam as
          variáveis de ambiente do servidor (OPENWA_BASE_URL, OPENWA_SESSION_ID, OPENWA_API_KEY).
        </p>
      </section>
    );
  }

  const status = data.status ?? 'not_found';
  const isReady = status === 'ready';
  const isGone = status === 'not_found';
  const showQr = (status === 'qr_ready' || status === 'initializing') && data.qr;

  const dotTone = isReady ? 'bg-emerald-500' : status === 'failed' || isGone ? 'bg-destructive' : 'bg-amber-500';

  return (
    <section className="mt-8" id="whatsapp-business">
      <h2 className="text-sm font-semibold">WhatsApp Business (não oficial)</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Canal extra pelo WhatsApp Web (QR code), ao lado do WhatsApp oficial. Aparece no filtro de contas como
        “WhatsApp Business”.
      </p>

      <div className="mt-3 space-y-3 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className={cn('size-2 rounded-full', dotTone, (status === 'initializing' || status === 'authenticating') && 'animate-pulse')} />
            <div>
              <p className="font-medium">{STATUS_LABEL[status]}</p>
              {isReady && (data.phone || data.pushName) && (
                <p className="text-xs text-muted-foreground">
                  {data.pushName ? `${data.pushName} · ` : ''}
                  {data.phone}
                </p>
              )}
              {data.lastError && !isReady && <p className="text-xs text-destructive">{data.lastError}</p>}
            </div>
          </div>
        </div>

        {showQr && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--chat-border)] p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={data.qr!} alt="QR code para conectar o WhatsApp Business" className="size-48" />
            <p className="text-center text-xs text-muted-foreground">
              Abra o WhatsApp no celular que vai usar neste canal → Aparelhos conectados → Conectar um aparelho.
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {!isReady && (
            <Button size="sm" disabled={busy} onClick={() => void action('start')} className="gap-1.5">
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <QrCode className="size-3.5" />}
              {showQr ? 'Gerar novo QR' : 'Conectar'}
            </Button>
          )}
          {isReady && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void action('logout')} className="gap-1.5">
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCcw className="size-3.5" />}
              Desconectar
            </Button>
          )}
          {!isGone && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="gap-1.5 text-destructive hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
              Excluir sessão
            </Button>
          )}
        </div>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir a sessão do WhatsApp Business?</DialogTitle>
            <DialogDescription>
              Isso apaga a conexão no servidor. O canal para de funcionar até você configurar uma sessão nova
              (precisa mexer nas variáveis de ambiente). As conversas já no CRM não são apagadas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void action('delete')}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

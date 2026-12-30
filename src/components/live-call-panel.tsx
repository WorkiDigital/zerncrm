'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Mic, MicOff, PhoneOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { liveCall } from '@/lib/calls/gateway-call';

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Cartão da ligação em andamento. Fica por cima de qualquer página até ela terminar. */
export function LiveCallPanel() {
  const call = useSyncExternalStore(liveCall.subscribe, liveCall.snapshot, () => null);
  const [now, setNow] = useState(0);
  const phase = call?.phase;

  useEffect(() => {
    if (phase !== 'active') return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'ended') return;
    const timer = setTimeout(liveCall.dismiss, 6_000);
    return () => clearTimeout(timer);
  }, [phase]);

  if (!call) return null;
  const status =
    call.phase === 'starting'
      ? 'Iniciando…'
      : call.phase === 'ringing'
        ? 'Chamando…'
        : call.phase === 'active'
          ? clock(now - (call.answeredAt ?? now))
          : call.message;

  return (
    <div
      role="dialog"
      aria-label="Ligação"
      className="fixed inset-x-3 top-3 z-50 flex items-center gap-3 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg sm:left-auto sm:right-4 sm:top-4 sm:w-80"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{call.name}</p>
        <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {status}
        </p>
      </div>
      {call.phase === 'ended' ? (
        <Button variant="ghost" size="icon" onClick={liveCall.dismiss} aria-label="Fechar">
          <X className="size-4" />
        </Button>
      ) : (
        <>
          <Button
            variant="outline"
            size="icon"
            onClick={liveCall.toggleMute}
            aria-pressed={call.muted}
            aria-label={call.muted ? 'Ligar microfone' : 'Desligar microfone'}
          >
            {call.muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
          </Button>
          <Button variant="destructive" size="icon" onClick={liveCall.hangup} aria-label="Desligar">
            <PhoneOff className="size-4" />
          </Button>
        </>
      )}
    </div>
  );
}

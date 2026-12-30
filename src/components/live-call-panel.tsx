'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Maximize2, Mic, MicOff, Minimize2, PhoneOff, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { liveCall, type LiveCallView } from '@/lib/calls/gateway-call';
import { avatarStyle, initials } from '@/lib/format';
import { cn } from '@/lib/utils';

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Altura relativa de cada barra das ondas. */
const BARS = [0.35, 0.6, 0.45, 0.85, 0.65, 1, 0.7, 0.9, 0.5, 0.75, 0.4];
/** Abaixo disso é ruído de fundo. */
const SPEAKING = 0.08;

function ContactAvatar({ call, className }: { call: LiveCallView; className: string }) {
  return (
    <Avatar className={cn('flex-none', className)}>
      {call.picture && <AvatarImage src={call.picture} alt="" referrerPolicy="no-referrer" />}
      <AvatarFallback className="font-medium" style={avatarStyle(call.avatarKey)}>
        {initials(call.name)}
      </AvatarFallback>
    </Avatar>
  );
}

/** Ondas de quem está falando, com o nome de quem é. */
function Voice({ call }: { call: LiveCallView }) {
  const mine = call.muted ? 0 : call.myLevel;
  const level = Math.max(call.theirLevel, mine);
  const speaker = level < SPEAKING ? null : call.theirLevel >= mine ? 'them' : 'me';
  return (
    <div className="flex flex-col items-center gap-1">
      <div aria-hidden className="flex h-12 items-center gap-1">
        {BARS.map((shape, i) => (
          <span
            key={i}
            className={cn(
              'w-1 rounded-full transition-[height] duration-200 motion-reduce:transition-none',
              speaker === 'me' ? 'bg-muted-foreground' : 'bg-primary',
            )}
            style={{ height: `${Math.max(8, (speaker ? level : 0) * shape * 100)}%` }}
          />
        ))}
      </div>
      <p className="h-4 text-xs text-muted-foreground">
        {speaker === 'them' ? `${call.name} falando` : speaker === 'me' ? 'Você falando' : call.muted ? 'Microfone desligado' : ''}
      </p>
    </div>
  );
}

/**
 * A ligação em andamento, por cima de qualquer página. No celular ocupa a tela toda e pode ser
 * minimizada para um cartão; no computador é sempre o cartão no canto.
 */
export function LiveCallPanel() {
  const call = useSyncExternalStore(liveCall.subscribe, liveCall.snapshot, () => null);
  const [now, setNow] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const phase = call?.phase;

  useEffect(() => {
    if (phase !== 'active') return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'ended') return;
    const timer = setTimeout(() => {
      liveCall.dismiss();
      setMinimized(false);
    }, 6_000);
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
  const ended = call.phase === 'ended';
  const close = () => {
    liveCall.dismiss();
    setMinimized(false);
  };

  const controls = (size: string) =>
    ended ? (
      <Button variant="outline" size="icon" className={size} onClick={close} aria-label="Fechar">
        <X />
      </Button>
    ) : (
      <>
        <Button
          variant={call.muted ? 'secondary' : 'outline'}
          size="icon"
          className={size}
          onClick={liveCall.toggleMute}
          aria-pressed={call.muted}
          aria-label={call.muted ? 'Ligar microfone' : 'Desligar microfone'}
        >
          {call.muted ? <MicOff /> : <Mic />}
        </Button>
        <Button variant="destructive" size="icon" className={size} onClick={liveCall.hangup} aria-label="Desligar">
          <PhoneOff />
        </Button>
      </>
    );

  return (
    <div role="dialog" aria-label="Ligação">
      {!minimized && (
        <div className="fixed inset-0 z-50 flex flex-col items-center bg-popover px-6 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)] text-popover-foreground sm:hidden">
          <Button variant="ghost" size="icon" className="self-start" onClick={() => setMinimized(true)} aria-label="Minimizar ligação">
            <Minimize2 />
          </Button>
          <div className="flex w-full flex-1 flex-col items-center justify-center gap-3 text-center">
            <ContactAvatar call={call} className="size-32 text-3xl" />
            <div className="w-full min-w-0">
              <p className="truncate text-2xl font-semibold">{call.name}</p>
              {call.contact && <p className="truncate text-sm text-muted-foreground">{call.contact}</p>}
            </div>
            <p className="text-lg tabular-nums" aria-live="polite">
              {status}
            </p>
            {call.phase === 'active' && <Voice call={call} />}
          </div>
          <div className="flex items-center gap-10">{controls('size-16 rounded-full [&_svg]:size-6')}</div>
        </div>
      )}

      <div
        className={cn(
          'fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg sm:left-auto sm:right-4 sm:top-4 sm:block sm:w-80',
          !minimized && 'hidden',
        )}
      >
        <div className="flex items-center gap-3">
          <ContactAvatar call={call} className="size-11 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{call.name}</p>
            <p className="truncate text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {status}
            </p>
          </div>
          {minimized && (
            <Button variant="ghost" size="icon" className="sm:hidden" onClick={() => setMinimized(false)} aria-label="Abrir ligação em tela cheia">
              <Maximize2 />
            </Button>
          )}
          {controls('')}
        </div>
        {call.phase === 'active' && (
          <div className="mt-2 max-sm:hidden">
            <Voice call={call} />
          </div>
        )}
      </div>
    </div>
  );
}

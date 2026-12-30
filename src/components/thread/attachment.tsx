'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ExternalLink, FileText, ImageIcon, Mic, Pause, Play } from 'lucide-react';
import { PLATFORM_LABELS } from '@/components/platform-icon';
import { resolveMediaUrl, safeHref } from '@/lib/media';
import { cn } from '@/lib/utils';
import type { Attachment, Platform } from '@/lib/types';

const VIDEO_TYPES = ['video', 'ig_reel', 'reel'];
// Shared posts/stories: legacy DB records pre-dating webhook normalization
// (which now maps them all to 'share') still carry the original Meta types.
const SHARE_TYPES = ['ig_post', 'share', 'ig_story', 'story_mention', 'post'];

const LINK_ROW =
  'flex items-center gap-2 rounded-lg bg-foreground/5 p-2 transition-colors hover:bg-foreground/10';

function payloadTitle(att: Attachment): string | undefined {
  return typeof att.payload?.title === 'string' && att.payload.title ? att.payload.title : undefined;
}

/** True for an image the bubble can show inline (used to pick the WhatsApp "photo only" layout). */
export function isInlineImage(att: Attachment): boolean {
  return att.type === 'image' && !att.requiresExternalView && Boolean(resolveMediaUrl(att));
}

// ---------------------------------------------------------------------------
// Voice note
// ---------------------------------------------------------------------------

const BAR_COUNT = 36;
const RATES = [1, 1.5, 2];
// O arquivo pode ainda não estar pronto quando a mensagem acaba de chegar: tenta de novo antes de desistir.
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

// Only one voice note plays at a time, like in WhatsApp.
let activeAudio: HTMLAudioElement | null = null;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Decorative bar heights, stable per audio. They are NOT the real waveform
 * (decoding every clip in the browser just to draw it is not worth it); they
 * only give each voice note the WhatsApp look. Progress and seeking are real.
 */
function barHeights(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const heights: number[] = [];
  let prev = 0.5;
  for (let i = 0; i < BAR_COUNT; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) + 1;
    const r = ((h >>> 0) % 1000) / 1000;
    prev = prev * 0.35 + r * 0.65; // smooth a little so it reads as speech, not noise
    heights.push(0.2 + prev * 0.8);
  }
  return heights;
}

function VoiceNote({ src, name }: { src: string; name?: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const retries = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heights = useMemo(() => barHeights(src), [src]);

  useEffect(() => {
    const audio = audioRef.current;
    // The browser can finish loading the metadata before React attaches the
    // listeners (server-rendered <audio>), so read what is already there.
    if (audio && audio.readyState >= 1 && Number.isFinite(audio.duration)) setDuration(audio.duration);
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (audio && activeAudio === audio) {
        audio.pause();
        activeAudio = null;
      }
    };
  }, []);

  const handleError = () => {
    const delay = RETRY_DELAYS_MS[retries.current];
    if (delay === undefined) {
      setFailed(true);
      // Se o arquivo não existe mais (404), tentar de novo não adianta.
      void fetch(src)
        .then((res) => setGone(res.status === 404))
        .catch(() => {});
      return;
    }
    retries.current += 1;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => audioRef.current?.load(), delay);
  };

  const retry = () => {
    retries.current = 0;
    setFailed(false);
  };

  if (gone) {
    return (
      <div className={LINK_ROW}>
        <Mic className="size-5 shrink-0 text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Áudio indisponível</span>
      </div>
    );
  }

  if (failed) {
    return (
      <div className={LINK_ROW}>
        <Mic className="size-5 shrink-0 text-muted-foreground" />
        <button type="button" onClick={retry} className="text-left text-sm underline-offset-2 hover:underline">
          Não carregou. Tentar de novo
        </button>
        <a href={safeHref(src)} target="_blank" rel="nofollow noopener noreferrer" className="ml-auto shrink-0 p-1" title="Baixar áudio" aria-label="Baixar áudio">
          <Download className="size-3.5 text-muted-foreground" />
        </a>
      </div>
    );
  }

  const progress = duration > 0 ? Math.min(1, time / duration) : 0;

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (activeAudio && activeAudio !== audio) activeAudio.pause();
    activeAudio = audio;
    try {
      await audio.play();
    } catch (error) {
      // Toque interrompido ou barrado pelo navegador não é arquivo com defeito.
      const name = error instanceof DOMException ? error.name : '';
      if (name !== 'AbortError' && name !== 'NotAllowedError') handleError();
    }
  };

  const seek = (event: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !(duration > 0)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setTime(audio.currentTime);
  };

  const cycleRate = () => {
    const audio = audioRef.current;
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
    if (audio) audio.playbackRate = next;
    setRate(next);
  };

  return (
    <div className="flex w-[15.5rem] max-w-full items-center gap-2.5 py-0.5" role="group" aria-label={name || 'Mensagem de voz'}>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setTime(0);
          if (activeAudio === audioRef.current) activeAudio = null;
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
        }}
        onError={handleError}
      />

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-foreground/60 transition-colors hover:text-foreground"
      >
        {playing ? <Pause className="size-6 fill-current" /> : <Play className="size-6 fill-current" />}
      </button>

      <div className="min-w-0 flex-1">
        <div
          className="relative flex h-7 cursor-pointer items-center justify-between gap-[2px]"
          onClick={seek}
          role="slider"
          aria-label="Posição do áudio"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
        >
          {heights.map((height, i) => (
            <span
              key={i}
              className={cn(
                'w-[3px] shrink-0 rounded-full',
                (i + 0.5) / BAR_COUNT <= progress ? 'bg-[var(--chat-check)]' : 'bg-foreground/25',
              )}
              style={{ height: `${Math.round(height * 100)}%` }}
            />
          ))}
          <span
            className="pointer-events-none absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--chat-check)]"
            style={{ left: `${progress * 100}%` }}
          />
        </div>
        <div className="mt-0.5 text-xs tabular-nums text-foreground/70">
          {formatClock(playing || time > 0 ? time : duration)}
        </div>
      </div>

      {playing ? (
        <button
          type="button"
          onClick={cycleRate}
          aria-label={`Velocidade ${rate}x`}
          className="shrink-0 rounded-full bg-foreground/10 px-2 py-1 text-xs font-semibold tabular-nums text-foreground/70 hover:bg-foreground/15"
        >
          {rate}x
        </button>
      ) : (
        <Mic className="size-5 shrink-0 text-foreground/40" aria-hidden />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

const EXT_COLORS: Record<string, string> = {
  pdf: 'bg-red-500',
  doc: 'bg-blue-600',
  docx: 'bg-blue-600',
  xls: 'bg-emerald-600',
  xlsx: 'bg-emerald-600',
  csv: 'bg-emerald-600',
  ppt: 'bg-orange-500',
  pptx: 'bg-orange-500',
  zip: 'bg-violet-500',
  rar: 'bg-violet-500',
  txt: 'bg-slate-500',
};

function fileExtension(att: Attachment): string {
  const fromName = att.name?.match(/\.([A-Za-z0-9]{1,5})$/)?.[1];
  if (fromName) return fromName.toLowerCase();
  const fromMime = att.mimeType?.split('/')[1]?.split(/[+;]/)[0];
  if (fromMime && /^[a-z0-9]{1,5}$/i.test(fromMime)) return fromMime.toLowerCase();
  try {
    const path = new URL(att.url ?? '', 'https://relative.invalid').pathname;
    const fromUrl = path.match(/\.([A-Za-z0-9]{1,5})$/)?.[1];
    if (fromUrl) return fromUrl.toLowerCase();
  } catch {
    /* no usable extension */
  }
  return '';
}

function DocumentCard({ att, href }: { att: Attachment; href: string }) {
  const ext = fileExtension(att);
  const label = ext ? ext.toUpperCase() : 'ARQUIVO';
  return (
    <a
      href={href}
      target="_blank"
      rel="nofollow noopener noreferrer"
      className="flex w-[16rem] max-w-full items-center gap-3 rounded-lg bg-foreground/[0.07] p-2.5 transition-colors hover:bg-foreground/[0.11]"
    >
      <span
        className={cn(
          'flex size-10 shrink-0 flex-col items-center justify-center gap-px rounded-md text-white',
          EXT_COLORS[ext] ?? 'bg-slate-500',
        )}
        aria-hidden
      >
        <FileText className="size-4" />
        <span className="text-[8px] font-bold leading-none tracking-wide">{label.slice(0, 4)}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-sm leading-snug">{att.name || 'Documento'}</span>
        <span className="mt-0.5 block text-xs text-foreground/70">{label}</span>
      </span>
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full border border-foreground/25 text-foreground/60"
        aria-label="Baixar arquivo"
      >
        <Download className="size-4" />
      </span>
    </a>
  );
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function AttachmentView({ att, platform }: { att: Attachment; platform: Platform }) {
  const url = resolveMediaUrl(att);
  // Message-derived hrefs go through the scheme allowlist; src attributes
  // (img/video/audio) keep `url` as-is.
  const linkHref = safeHref(url);
  const rawHref = safeHref(att.url);

  // Media the platform won't let us hotlink inline (e.g. X DM photos need
  // OAuth 1.0a) gets an open-on-platform row instead.
  if (att.requiresExternalView && rawHref) {
    return (
      <a href={rawHref} target="_blank" rel="nofollow noopener noreferrer" className={LINK_ROW}>
        <ImageIcon className="size-5 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm">{att.name || `Ver no ${PLATFORM_LABELS[platform]}`}</span>
        <ExternalLink className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </a>
    );
  }

  if (att.type === 'image' && url) {
    return (
      <a href={linkHref} target="_blank" rel="nofollow noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={att.name || 'Imagem anexada'}
          loading="lazy"
          className="max-h-80 w-auto max-w-full cursor-pointer rounded-md object-cover transition-opacity hover:opacity-90"
        />
      </a>
    );
  }

  if (VIDEO_TYPES.includes(att.type) && url) {
    return (
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        poster={att.previewUrl}
        className="max-h-80 max-w-full rounded-md bg-black/80"
      />
    );
  }

  if (att.type === 'audio' && url) {
    return <VoiceNote src={url} name={att.name} />;
  }

  if (att.type === 'file' && linkHref) {
    return <DocumentCard att={att} href={linkHref} />;
  }

  if (att.type === 'sticker' && url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="Figurinha" loading="lazy" className="max-h-[120px] max-w-[120px] rounded" />;
  }

  if (SHARE_TYPES.includes(att.type) && rawHref) {
    return (
      <a href={rawHref} target="_blank" rel="nofollow noopener noreferrer" className={LINK_ROW}>
        <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm">{payloadTitle(att) || 'Conteúdo compartilhado'}</span>
      </a>
    );
  }

  // Catch-all for unknown platform types (template, fallback, ephemeral, ...)
  // so message bubbles are never completely empty.
  if (rawHref) {
    return (
      <a href={rawHref} target="_blank" rel="nofollow noopener noreferrer" className={LINK_ROW}>
        <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm">{payloadTitle(att) || 'Conteúdo compartilhado'}</span>
      </a>
    );
  }
  return <span className="text-xs italic text-muted-foreground">{payloadTitle(att) || '[Conteúdo compartilhado]'}</span>;
}

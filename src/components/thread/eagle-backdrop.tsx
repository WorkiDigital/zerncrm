'use client';

import { useEffect, useRef, useState } from 'react';

type Mode = 'light' | 'dark';

const SOURCES: Record<Mode, { video: string; poster: string }> = {
  light: { video: '/videos/aguia-claro.mp4', poster: '/videos/aguia-claro.jpg' },
  dark: { video: '/videos/aguia-escuro.mp4', poster: '/videos/aguia-escuro.jpg' },
};

function readMode(): Mode {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

/** Tema ativo do CRM: a classe `dark` no <html>, mantida por lib/theme.ts. */
function useThemeMode(): Mode | null {
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    setMode(readMode());
    const observer = new MutationObserver(() => setMode(readMode()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return mode;
}

function useMediaQuery(query: string): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(query);
    setMatches(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/**
 * Fundo animado do painel de conversas sem conversa aberta. Só existe no
 * estado vazio: ao abrir uma conversa o componente sai da tela, e o vídeo
 * para junto. Carrega só o vídeo do tema ativo, pausa com a aba em segundo
 * plano, e com "reduzir movimento" mostra só a imagem parada.
 */
export function EagleBackdrop({
  fit = 'contain',
  minWidth = 768,
}: {
  /** `cover` enche o painel (login); `contain` mostra o quadro inteiro. */
  fit?: 'contain' | 'cover';
  /** Largura mínima da tela para baixar o vídeo; abaixo disso nem carrega. */
  minWidth?: number;
} = {}) {
  const mode = useThemeMode();
  // O painel só aparece a partir de `minWidth`; abaixo disso nem baixa o vídeo.
  const isDesktop = useMediaQuery(`(min-width: ${minWidth}px)`);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  return (
    // A cor de fundo é a do próprio vídeo e troca junto com o tema, então o
    // espaço que o vídeo não cobre e a troca de vídeo nunca piscam.
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#f8f9f4] dark:bg-[#050505]"
    >
      {mode && isDesktop && reduceMotion !== null ? (
        <EagleVideo key={mode} mode={mode} reduceMotion={reduceMotion} fit={fit} />
      ) : null}
    </div>
  );
}

function EagleVideo({
  mode,
  reduceMotion,
  fit,
}: {
  mode: Mode;
  reduceMotion: boolean;
  fit: 'contain' | 'cover';
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const { video, poster } = SOURCES[mode];

  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion) return;
    const sync = () => {
      if (document.hidden) {
        el.pause();
      } else {
        // O navegador pode recusar o play (economia de bateria); o fundo
        // continua mostrando a imagem parada.
        el.play().catch(() => {});
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      el.pause();
    };
  }, [reduceMotion, video]);

  return (
    <video
      ref={ref}
      src={video}
      poster={poster}
      autoPlay={!reduceMotion}
      muted
      loop
      playsInline
      controls={false}
      preload={reduceMotion ? 'none' : 'auto'}
      disablePictureInPicture
      tabIndex={-1}
      onLoadedData={() => setReady(true)}
      onError={() => setReady(true)}
      className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-[800ms] ease-out motion-reduce:transition-none ${
        fit === 'cover' ? 'object-cover object-right' : 'object-contain object-[right_center]'
      }`}
      style={{ opacity: ready || reduceMotion ? 1 : 0 }}
    />
  );
}

import { useEffect, useState } from 'react';

/**
 * Vira `true` na primeira vez que `open` for verdadeiro e continua assim. Serve para montar um
 * componente pesado só quando ele é usado e mantê-lo montado depois (animação de fechar e estado).
 */
export function useEverOpened(open: boolean): boolean {
  const [ever, setEver] = useState(open);
  if (open && !ever) setEver(true);
  return ever || open;
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * Baixa em segundo plano, quando o navegador fica ocioso, o código de algo que só abre por clique.
 * A primeira carga fica menor e o clique não espera o download. `load` precisa ser estável
 * (função definida fora do componente).
 */
export function useIdlePreload(load: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(load, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    // Safari antigo não tem requestIdleCallback.
    const timer = setTimeout(load, 2000);
    return () => clearTimeout(timer);
  }, [load, enabled]);
}

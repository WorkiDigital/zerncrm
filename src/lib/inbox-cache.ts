import type { Conversation } from '@/lib/types';

/**
 * Última lista de conversas guardada neste aparelho, para a tela abrir com algo enquanto o servidor responde.
 * Apagada ao passar pelo login (sair ou sessão vencida). Falha de armazenamento só desliga o atalho.
 */
const PREFIX = 'zerncrm:inbox:';
const MAX_ITEMS = 50;
const MAX_AGE_MS = 24 * 60 * 60_000;

export function readInbox(key: string): Conversation[] | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { at?: number; items?: Conversation[] };
    if (!saved.at || Date.now() - saved.at > MAX_AGE_MS || !Array.isArray(saved.items) || !saved.items.length) {
      return null;
    }
    return saved.items;
  } catch {
    return null;
  }
}

export function writeInbox(key: string, items: Conversation[]): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), items: items.slice(0, MAX_ITEMS) }));
  } catch {
    // Sem espaço ou armazenamento bloqueado.
  }
}

export function clearInbox(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Armazenamento bloqueado: não há o que apagar.
  }
}

import type { Platform } from './types';

const has = (platforms: Platform[]) => (p: Platform) => platforms.includes(p);

export const supportsAttachments = has(['telegram', 'facebook', 'twitter', 'instagram', 'whatsapp']);
export const supportsReply = has(['whatsapp', 'telegram']);
export const supportsReactions = has(['whatsapp', 'telegram']);
export const supportsTyping = has(['facebook', 'telegram', 'whatsapp']);
export const supportsEdit = has(['telegram']);
export const supportsDelete = has(['telegram', 'twitter', 'bluesky', 'reddit']);

export const NEW_CONVERSATION_PLATFORMS: Platform[] = ['twitter', 'bluesky', 'reddit', 'whatsapp'];
export const MESSAGE_PLATFORMS: Platform[] = [
  'facebook',
  'instagram',
  'twitter',
  'bluesky',
  'reddit',
  'telegram',
  'whatsapp',
];

/** Canais exibidos neste CRM: WhatsApp (API oficial) e Direct do Instagram. */
export const CRM_PLATFORMS: Platform[] = ['whatsapp', 'instagram'];

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export const isWhatsApp = (p: Platform) => p === 'whatsapp';

/** Canal que este CRM mostra (WhatsApp e Instagram). */
export const isCrmPlatform = (p: string | undefined | null): p is Platform =>
  !!p && (CRM_PLATFORMS as string[]).includes(p);

/**
 * WhatsApp da API não oficial (OpenWA, conta "openwa:<sessão>"). Lá não existem
 * janela de 24 horas nem templates, e mensagens interativas/localização/contato não são
 * suportadas; texto, imagem, vídeo, áudio (inclusive nota de voz), arquivo e link de
 * chamada funcionam.
 */
export const isUnofficialAccount = (accountId: string | undefined): boolean =>
  !!accountId?.startsWith('openwa:');

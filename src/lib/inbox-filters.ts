import type { Conversation } from './types';

export const INBOX_KINDS = ['all', 'individual', 'group'] as const;
export const INBOX_VIEWS = ['all', 'unread', 'mine', 'unassigned'] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];
export type InboxView = (typeof INBOX_VIEWS)[number];

/** OpenWA provides isGroup; older WhatsApp records can still carry only a group JID. */
export function isGroupConversation(c: Pick<Conversation, 'platform' | 'isGroup' | 'id' | 'participantId'>): boolean {
  return c.platform === 'whatsapp' && (
    c.isGroup === true || c.id.endsWith('@g.us') || (c.participantId?.endsWith('@g.us') ?? false)
  );
}

/** View filters apply only to authorized, loaded rows. undefined = no visible lead. */
export function matchesInboxView(
  c: Conversation,
  kind: InboxKind,
  view: InboxView,
  ownerId: string | null | undefined,
  meId: string | undefined,
): boolean {
  const group = isGroupConversation(c);
  if (kind === 'group' && !group) return false;
  if (kind === 'individual' && group) return false;
  if (view === 'unread') return (c.unreadCount ?? 0) > 0;
  if (view === 'mine') return !group && Boolean(meId && ownerId === meId);
  if (view === 'unassigned') return !group && ownerId === null;
  return true;
}

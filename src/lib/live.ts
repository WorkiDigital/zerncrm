import type { Conversation } from './types';

/** Changes whenever a conversation among the newest ones gets a new message or appears. */
export function conversationsSignature(conversations: Pick<Conversation, 'id' | 'updatedTime'>[]): string {
  return conversations
    .slice(0, 20)
    .map((c) => `${c.id}:${c.updatedTime}`)
    .join('|');
}

const ID_24 = /^[0-9a-f]{24}$/i;

/** Endereço da conversa no CRM (`/?conversation=<conta>:<conversa>`). Sem conta conhecida, abre o início. */
export function conversationUrl(accountId: string, conversationId: string): string {
  if (!ID_24.test(accountId) || !conversationId) return '/';
  return `/?conversation=${encodeURIComponent(`${accountId}:${conversationId}`)}`;
}

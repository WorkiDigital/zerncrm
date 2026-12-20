/**
 * Reads a conversation's messages and extracts what the Resultados page needs:
 * when the lead first wrote, when we first answered, whether the lead came back
 * after that answer, and who spoke last.
 */
export type Direction = 'incoming' | 'outgoing';

export interface MessageLike {
  direction: Direction;
  createdAt: string;
}

export interface MessageStats {
  first_inbound_at: string | null;
  first_reply_at: string | null;
  engaged_at: string | null;
  last_direction: Direction | null;
}

function time(m: MessageLike) {
  return new Date(m.createdAt).getTime();
}

/** `lastDirection` overrides the last message when only the first page was read. */
export function computeMessageStats(
  messages: MessageLike[],
  lastDirection?: Direction | null,
): MessageStats {
  const sorted = messages.filter((m) => Number.isFinite(time(m))).sort((a, b) => time(a) - time(b));
  const firstIn = sorted.find((m) => m.direction === 'incoming');
  const firstReply = firstIn
    ? sorted.find((m) => m.direction === 'outgoing' && time(m) >= time(firstIn))
    : undefined;
  const engaged = firstReply
    ? sorted.find((m) => m.direction === 'incoming' && time(m) > time(firstReply))
    : undefined;
  return {
    first_inbound_at: firstIn?.createdAt ?? null,
    first_reply_at: firstReply?.createdAt ?? null,
    engaged_at: engaged?.createdAt ?? null,
    last_direction: lastDirection ?? sorted.at(-1)?.direction ?? null,
  };
}

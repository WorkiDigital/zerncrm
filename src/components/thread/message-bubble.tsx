'use client';

import { useState } from 'react';
import { MapPin, Pencil, Reply, SmilePlus, Trash2, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { QUICK_REACTIONS, supportsDelete, supportsEdit, supportsReactions, supportsReply } from '@/lib/capabilities';
import { messagePreviewText } from '@/lib/format';
import {
  getContacts,
  getLocation,
  getQuickReplyBadge,
  getQuotedMessageId,
  getWaInteractive,
} from '@/lib/message-metadata';
import { safeHref } from '@/lib/media';
import { isOptimisticId } from '@/lib/optimistic';
import { cn } from '@/lib/utils';
import type { Conversation, Message } from '@/lib/types';
import { AttachmentView, isInlineImage } from './attachment';
import { DeliveryStatusIcon } from './delivery-status-icon';
import { EditedLabel } from './edited-label';
import { InteractivePreview } from './interactive-preview';

export interface MessageBubbleProps {
  msg: Message;
  conversation: Conversation;
  /** Resolve metadata.quotedMessageId to the quoted message (when loaded). */
  messageById: Map<string, Message>;
  highlighted: boolean;
  onQuoteClick: (id: string) => void;
  onReact: (msg: Message, emoji: string) => void;
  onReply: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onDelete: (msg: Message) => void;
}

/** Quick-reaction emoji + contextual action buttons, shared by the inline (sm+) and popover (<sm) toolbars. */
function MessageActionButtons({
  msg,
  canReact,
  canReply,
  canEdit,
  canDelete,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onAction,
}: {
  msg: Message;
  canReact: boolean;
  canReply: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onReact: (msg: Message, emoji: string) => void;
  onReply: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onDelete: (msg: Message) => void;
  /** Called after any action is selected (used to close the mobile popover). */
  onAction?: () => void;
}) {
  return (
    <>
      {canReact &&
        QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onReact(msg, emoji);
              onAction?.();
            }}
            title={`Reagir ${emoji}`}
            aria-label={`Reagir ${emoji}`}
            className="px-0.5 text-base leading-none transition-transform hover:scale-125"
          >
            {emoji}
          </button>
        ))}
      {canReply && (
        <button
          type="button"
          onClick={() => {
            onReply(msg);
            onAction?.();
          }}
          title="Responder"
          aria-label="Responder"
          className="p-1 text-muted-foreground hover:text-foreground"
        >
          <Reply className="size-4" />
        </button>
      )}
      {canEdit && (
        <button
          type="button"
          onClick={() => {
            onEdit(msg);
            onAction?.();
          }}
          title="Editar"
          aria-label="Editar mensagem"
          className="p-1 text-muted-foreground hover:text-foreground"
        >
          <Pencil className="size-4" />
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          onClick={() => {
            onDelete(msg);
            onAction?.();
          }}
          title="Apagar"
          aria-label="Apagar mensagem"
          className="p-1 text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-4" />
        </button>
      )}
    </>
  );
}

export function MessageBubble({
  msg,
  conversation,
  messageById,
  highlighted,
  onQuoteClick,
  onReact,
  onReply,
  onEdit,
  onDelete,
}: MessageBubbleProps) {
  const outgoing = msg.direction === 'outgoing';
  const platform = conversation.platform;
  const optimistic = isOptimisticId(msg.id);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);

  const quotedId = getQuotedMessageId(msg.metadata);
  const quoted = quotedId ? messageById.get(quotedId) : undefined;
  const badgeLabel = getQuickReplyBadge(msg.metadata);
  const waInteractive = getWaInteractive(msg.metadata);
  const location = getLocation(msg.metadata);
  const contacts = getContacts(msg.metadata);

  const canReact = supportsReactions(platform);
  const canReply = supportsReply(platform);
  const canEdit = outgoing && supportsEdit(platform);
  const canDelete = outgoing && supportsDelete(platform);
  // WhatsApp "photo only" bubble: just the picture(s), with the time laid over the corner.
  const photoOnly =
    !msg.message &&
    !quotedId &&
    !badgeLabel &&
    !waInteractive &&
    !location &&
    contacts.length === 0 &&
    !(msg.reactions && msg.reactions.length > 0) &&
    !!msg.attachments?.length &&
    msg.attachments.every(isInlineImage);

  // No toolbar on optimistic stubs: they have no server id to act on yet.
  const hasToolbar = !optimistic && (canReact || canReply || canEdit || canDelete);

  return (
    <div className={cn('group flex items-center gap-1', outgoing ? 'justify-end' : 'justify-start')}>
      {/* Toolbar flanks the bubble: left of outgoing, right of incoming.
          From sm up: full row revealed on hover/focus. Below sm: a single
          compact trigger opens the actions in a popover to avoid clutter. */}
      {hasToolbar && (
        <>
          <div
            className={cn(
              'hidden shrink-0 items-center gap-0.5 transition-opacity sm:flex sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100',
              outgoing ? 'order-first' : 'order-last',
            )}
          >
            <MessageActionButtons
              msg={msg}
              canReact={canReact}
              canReply={canReply}
              canEdit={canEdit}
              canDelete={canDelete}
              onReact={onReact}
              onReply={onReply}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          </div>
          <div className={cn('flex shrink-0 items-center sm:hidden', outgoing ? 'order-first' : 'order-last')}>
            <Popover open={mobileActionsOpen} onOpenChange={setMobileActionsOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title="Ações da mensagem"
                  aria-label="Ações da mensagem"
                  className="p-1 text-muted-foreground hover:text-foreground"
                >
                  <SmilePlus className="size-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="flex w-auto items-center gap-0.5 p-1.5">
                <MessageActionButtons
                  msg={msg}
                  canReact={canReact}
                  canReply={canReply}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onReact={onReact}
                  onReply={onReply}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onAction={() => setMobileActionsOpen(false)}
                />
              </PopoverContent>
            </Popover>
          </div>
        </>
      )}

      <div
        data-message-id={msg.id}
        className={cn(
          'max-w-[85%] rounded-2xl transition-shadow sm:max-w-[70%]',
          photoOnly ? 'relative p-1' : 'px-3 py-2',
          outgoing ? 'bg-[var(--chat-bubble-outgoing)]' : 'bg-[var(--chat-bubble-incoming)]',
          highlighted && 'ring-2 ring-primary/70',
        )}
      >
        {/* Quoted message this one replies to (WhatsApp context / Telegram reply). */}
        {quotedId && (
          <button
            type="button"
            onClick={() => onQuoteClick(quotedId)}
            className="mb-1.5 block w-full rounded border-l-2 border-primary/60 bg-foreground/5 px-2 py-1 text-left text-xs"
          >
            <span className="block truncate font-medium opacity-90">
              {quoted
                ? quoted.direction === 'outgoing'
                  ? 'Você'
                  : conversation.participantName || quoted.senderName || 'Mensagem'
                : 'Mensagem'}
            </span>
            <span className="block truncate opacity-70">
              {quoted ? messagePreviewText(quoted) : 'Mensagem original'}
            </span>
          </button>
        )}

        {badgeLabel && (
          <Badge variant="secondary" className="mb-1 rounded-full">
            {badgeLabel}
          </Badge>
        )}

        {msg.attachments && msg.attachments.length > 0 && (
          <div className={cn('space-y-2', !photoOnly && 'mb-2')}>
            {msg.attachments.map((att, i) => (
              <AttachmentView key={att.id ?? i} att={att} platform={platform} />
            ))}
          </div>
        )}

        {msg.message && (
          <p className="whitespace-pre-wrap break-words text-sm">{msg.message}</p>
        )}

        {waInteractive && <InteractivePreview meta={waInteractive} />}

        {/* Location pin card (opens Google Maps). */}
        {location && (
          <a
            href={safeHref(
              `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.latitude},${location.longitude}`)}`,
            )}
            target="_blank"
            rel="nofollow noopener noreferrer"
            className="mt-1 flex items-center gap-2 rounded-lg border border-foreground/15 bg-foreground/5 p-2 text-sm hover:opacity-90"
          >
            <MapPin className="size-4 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{location.name || 'Localização'}</span>
              {location.address && (
                <span className="block truncate text-xs opacity-70">{location.address}</span>
              )}
            </span>
          </a>
        )}

        {contacts.map((contact, i) => (
          <div
            key={i}
            className="mt-1 flex items-center gap-2 rounded-lg border border-foreground/15 bg-foreground/5 p-2 text-sm"
          >
            <User className="size-4 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{contact.formattedName}</span>
              {contact.phone && <span className="block truncate text-xs opacity-70">{contact.phone}</span>}
            </span>
          </div>
        ))}

        {msg.reactions && msg.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {msg.reactions.map((r, i) => (
              <span
                key={i}
                className="inline-flex items-center rounded-full bg-foreground/10 px-1.5 py-0.5 text-xs"
                title={r.fromMe ? 'Você reagiu' : 'O contato reagiu'}
              >
                {r.emoji}
              </span>
            ))}
          </div>
        )}

        <div
          className={cn(
            'flex items-center justify-end gap-1.5 text-[11px]',
            photoOnly
              ? 'pointer-events-none absolute bottom-2 right-2.5 rounded-full bg-black/45 px-1.5 py-0.5 text-white'
              : 'mt-1',
          )}
        >
          <span className={photoOnly ? 'opacity-95' : 'opacity-60'}>
            {new Date(msg.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </span>
          {msg.isEdited && (
            <>
              <span className="opacity-60">·</span>
              <EditedLabel msg={msg} />
            </>
          )}
          {outgoing && (
            <DeliveryStatusIcon
              status={msg.deliveryStatus}
              error={msg.deliveryError}
              optimistic={optimistic}
            />
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import { BellRing } from 'lucide-react';
import { PlatformIcon } from '@/components/platform-icon';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  conversationDisplayName,
  conversationContactLabel,
  formatPhonePretty,
  localizePreview,
  formatRelativeTime,
  avatarStyle,
  initials,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Lead, PipelineStage, Tag } from '@/lib/crm-types';
import { isGroupConversation } from '@/lib/inbox-filters';
import { describeRadar, radarState } from '@/lib/radar';
import { UsersRound } from 'lucide-react';
import type { Conversation } from '@/lib/types';
import { TagChip } from '@/components/pipeline/lead-tags';
import { isVerifiedType, XVerifiedBadge } from './verified-badge';

export function ConversationRow({
  conversation,
  isSelected,
  allAccountsMode,
  onSelect,
  tags = [],
  stage,
  calledLead,
}: {
  conversation: Conversation;
  isSelected: boolean;
  /** No account filter active: show the platform badge + "via account" chip. */
  allAccountsMode: boolean;
  onSelect: (conv: Conversation) => void;
  tags?: Tag[];
  stage?: PipelineStage;
  /** Lead desta conversa, quando o robô chamou a equipe e ninguém respondeu. */
  calledLead?: Lead;
}) {
  const name = conversationDisplayName(conversation);
  const unread = (conversation.unreadCount ?? 0) > 0;
  const group = isGroupConversation(conversation);

  // Em grupo, a prévia mostra quem mandou: "Fulano: última mensagem" — igual ao WhatsApp.
  const preview = group && conversation.lastMessageSenderName
    ? `${conversation.lastMessageSenderName}: ${localizePreview(conversation.lastMessage)}`
    : localizePreview(conversation.lastMessage);

  const contactId = conversationContactLabel(conversation);

  // MY account ("via ..."): answers "which of my inboxes is this?" when the
  // list spans all accounts. accountUsername is the display phone number for
  // WhatsApp, the handle for everything else.
  const viaAccount =
    allAccountsMode && conversation.accountUsername
      ? conversation.platform === 'whatsapp'
        ? formatPhonePretty(conversation.accountUsername)
        : `@${conversation.accountUsername}`
      : null;

  const called = calledLead ? describeRadar(radarState(calledLead)) : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(conversation)}
      aria-current={isSelected ? 'true' : undefined}
      className={cn(
        'flex min-h-[76px] w-full items-center gap-3 rounded-lg border border-transparent border-b-[var(--chat-border)] px-2.5 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        isSelected
          ? 'border-[var(--inbox-selected-border)] bg-[var(--inbox-selected)] shadow-[inset_3px_0_0_var(--inbox-gold)]'
          : 'hover:bg-[var(--chat-hover)]',
      )}
    >
      <div className="relative flex-none">
        <Avatar className="size-11 md:size-12">
          {conversation.participantPicture && (
            <AvatarImage src={conversation.participantPicture} alt="" referrerPolicy="no-referrer" />
          )}
          <AvatarFallback
            className="text-sm font-medium"
            style={avatarStyle(conversation.participantId ?? name)}
          >
            {group ? <UsersRound className="size-5" /> : initials(name)}
          </AvatarFallback>
        </Avatar>
        {allAccountsMode && (
          <span className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full border border-[var(--chat-border)] bg-[var(--chat-surface)]">
            <PlatformIcon platform={conversation.platform} className="size-2.5" />
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={cn('truncate text-sm', unread || isSelected ? 'font-semibold' : 'font-medium')}>{name}</span>
          {isVerifiedType(conversation.participantVerifiedType) && (
            <XVerifiedBadge type={conversation.participantVerifiedType} />
          )}
          <span className="ml-auto flex-none text-xs text-muted-foreground">
            {formatRelativeTime(conversation.updatedTime)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span
            className={cn(
              'truncate text-xs',
              unread ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            {preview || 'Mensagem sem texto'}
          </span>
          {unread && <span aria-label={`${conversation.unreadCount} não lidas`} className="ml-auto flex min-w-5 flex-none items-center justify-center rounded-full bg-[var(--inbox-unread)] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">{(conversation.unreadCount ?? 0) > 99 ? '99+' : conversation.unreadCount}</span>}
        </div>
        {called && (
          <div className={cn('mt-0.5 flex items-center gap-1 text-xs font-medium', called.tone === 'red' ? 'text-destructive' : 'text-[var(--chat-warning-fg)]')} title={called.title}>
            <BellRing className="size-3.5 flex-none" aria-hidden />
            <span className="truncate">{called.text}</span>
          </div>
        )}
        {tags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {tags.slice(0, 3).map((t) => (
              <TagChip key={t.id} tag={t} className="py-0 text-xs" />
            ))}
            {tags.length > 3 && <span className="text-xs text-muted-foreground">+{tags.length - 3}</span>}
          </div>
        )}
        {(contactId || viaAccount || (stage && !group)) && (
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {stage && !group && <span className="flex min-w-0 items-center gap-1"><span className="size-1.5 flex-none rounded-full" style={{ backgroundColor: stage.color }} /><span className="truncate">{stage.name}</span></span>}
            {contactId && <span className="min-w-0 truncate">{contactId}</span>}
            {viaAccount && (
              <span className="max-w-44 flex-none truncate rounded-full bg-muted px-1.5 py-px text-xs">
                via {viaAccount}
              </span>
            )}
          </div>
        )}
      </div>
    </button>
  );
}

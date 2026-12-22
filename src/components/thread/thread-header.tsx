'use client';

import type { ReactNode } from 'react';
import { ArrowLeft, ExternalLink, Search } from 'lucide-react';
import { PLATFORM_LABELS, PlatformIcon } from '@/components/platform-icon';
import { isVerifiedType, XVerifiedBadge } from '@/components/conversation-list/verified-badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  avatarStyle,
  conversationDisplayName,
  conversationContactLabel,
  formatRelativeTime,
  initials,
} from '@/lib/format';
import type { Conversation } from '@/lib/types';

export function ThreadHeader({
  conversation,
  onBack,
  onToggleSearch,
  actionsSlot,
}: {
  conversation: Conversation;
  onBack: () => void;
  /** Toggles the in-thread search bar (thread-pane owns the state). */
  onToggleSearch?: () => void;
  /** Task 9 mounts the block-menu / call button here. */
  actionsSlot?: ReactNode;
}) {
  const name = conversationDisplayName(conversation);

  const contactSub = conversationContactLabel(conversation);
  const lastActive = conversation.updatedTime ? formatRelativeTime(conversation.updatedTime) : null;

  return (
    <header className="flex h-16 flex-none items-center gap-3 border-b border-[var(--chat-border)] bg-[var(--chat-surface)] px-3 md:h-[72px] md:px-5">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={onBack}
        aria-label="Voltar para as conversas"
      >
        <ArrowLeft className="size-4" />
      </Button>
      <Avatar className="size-10 flex-none md:size-12">
        {conversation.participantPicture && (
          <AvatarImage src={conversation.participantPicture} alt="" referrerPolicy="no-referrer" />
        )}
        <AvatarFallback
          className="text-sm font-medium"
          style={avatarStyle(conversation.participantId ?? name)}
        >
          {initials(name)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <h2 className="flex items-center gap-1.5 truncate text-base font-semibold tracking-tight">
          <span className="truncate">{name}</span>
          {isVerifiedType(conversation.participantVerifiedType) && (
            <XVerifiedBadge type={conversation.participantVerifiedType} />
          )}
        </h2>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground">
            <PlatformIcon platform={conversation.platform} className="size-3.5 flex-none" />
            <span className="hidden flex-none sm:inline">{PLATFORM_LABELS[conversation.platform]}</span>
            {contactSub && <span className="hidden sm:inline">·</span>}
            {contactSub && <span className="truncate">{contactSub}</span>}
            {contactSub && lastActive && <span>·</span>}
            {lastActive && <span className="flex-none">Atividade {lastActive}</span>}
          </p>
      </div>
      <div className="flex flex-none items-center gap-1.5">
        {onToggleSearch && (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            onClick={onToggleSearch}
            aria-label="Buscar na conversa"
          >
            <Search className="size-4" />
          </Button>
        )}
        {conversation.url && (
          <Button asChild variant="ghost" size="icon" className="text-muted-foreground">
            <a
              href={conversation.url}
              target="_blank"
              rel="nofollow noopener noreferrer"
              title={`Abrir no ${PLATFORM_LABELS[conversation.platform]}`}
              aria-label={`Abrir no ${PLATFORM_LABELS[conversation.platform]}`}
            >
              <ExternalLink className="size-4" />
            </a>
          </Button>
        )}
        {actionsSlot}
      </div>
    </header>
  );
}

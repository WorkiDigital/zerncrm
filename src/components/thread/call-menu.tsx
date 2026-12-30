'use client';

import { useState } from 'react';
import { Loader2, Phone, PhoneCall, Video } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { apiFetch, ApiError } from '@/lib/api-client';
import { liveCall } from '@/lib/calls/gateway-call';
import { conversationContactLabel, conversationDisplayName } from '@/lib/format';
import type { Conversation } from '@/lib/types';

/** Botão de telefone do WhatsApp não oficial: liga pelo computador ou envia um link de chamada na conversa. */
export function CallMenu({ conversation, onSent }: { conversation: Conversation; onSent: () => void }) {
  const [sending, setSending] = useState(false);
  const base = `/api/conversations/${encodeURIComponent(conversation.id)}`;
  const post = <T,>(url: string, body: Record<string, unknown>) =>
    apiFetch<T>(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: conversation.accountId, ...body }),
    });

  const send = async (type: 'audio' | 'video') => {
    if (sending) return;
    setSending(true);
    try {
      const res = await post<{ data: { link: string } }>(`${base}/calls`, { type });
      const label = type === 'video' ? '📹 Chamada de vídeo' : '📞 Chamada de voz';
      await post(`${base}/messages`, { message: `${label}: ${res.data.link}` });
      toast.success('Link de chamada enviado');
      onSent();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Não foi possível enviar o link de chamada');
    } finally {
      setSending(false);
    }
  };

  const call = () => {
    const name = conversationDisplayName(conversation);
    const started = liveCall.start({
      conversationId: conversation.id,
      accountId: conversation.accountId,
      name,
      contact: conversationContactLabel(conversation) || null,
      picture: conversation.participantPicture || null,
      avatarKey: conversation.participantId ?? name,
    });
    if (!started) toast.error('Você já está em uma ligação.');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={sending} title="Ligar" aria-label="Ligar">
          {sending ? <Loader2 className="size-4 animate-spin" /> : <Phone className="size-4" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={call}>
          <PhoneCall className="size-4" /> Ligar agora
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Enviar link de chamada</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void send('audio')}>
          <Phone className="size-4" /> Voz
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void send('video')}>
          <Video className="size-4" /> Vídeo
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

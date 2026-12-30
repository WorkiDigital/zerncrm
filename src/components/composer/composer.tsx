'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  ImageIcon,
  Loader2,
  MapPin,
  MousePointerClick,
  MessageSquare,
  Phone,
  StickyNote,
  Paperclip,
  Send,
  SmilePlus,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { apiFetch, ApiError } from '@/lib/api-client';
import { isUnofficialAccount, isWhatsApp, supportsAttachments, supportsReply, supportsTyping } from '@/lib/capabilities';
import { messagePreviewText } from '@/lib/format';
import { isWhatsAppOutside24h, makeOptimisticMessage } from '@/lib/optimistic';
import { useEverOpened, useIdlePreload } from '@/hooks/useLazyMount';
import { useSavedReplies } from '@/hooks/useSavedReplies';
import { useTemplateComposer } from '@/hooks/useTemplateComposer';
import { useAddNote, useLeads } from '@/hooks/useCrm';
import { isGroupConversation } from '@/lib/inbox-filters';
import { cn } from '@/lib/utils';
import type { SavedReply } from '@/lib/crm-types';
import type { Account, Conversation, Message } from '@/lib/types';
import type { InteractiveSendPayload } from './interactive-drawer';
import type { ExtraMode, ExtraSendPayload } from './location-contact-drawer';
import { TemplateFields } from './template-fields';
import { VoiceRecorder } from './voice-recorder';

/**
 * Stable composer contract. Task 8 expands the internals (attachments, voice,
 * WhatsApp templates / interactive, typing) behind these same props; the
 * thread-pane wiring doesn't change.
 */
export interface ComposerProps {
  conversation: Conversation;
  account: Account | null;
  replyingTo: Message | null;
  onCancelReply: () => void;
  addOptimistic: (m: Message) => void;
  removeOptimistic: (id: string) => void;
  refreshHead: () => Promise<void>;
  patchConversation?: (id: string, patch: Partial<Conversation>) => void;
  messages: Message[];
  messagesLoading: boolean;
}

// Gavetas que só abrem pelo menu de anexo: ficam fora da primeira carga.
const loadInteractiveDrawer = () => import('./interactive-drawer').then((m) => m.InteractiveDrawer);
const loadLocationContactDrawer = () => import('./location-contact-drawer').then((m) => m.LocationContactDrawer);
const InteractiveDrawer = dynamic(loadInteractiveDrawer, { ssr: false });
const LocationContactDrawer = dynamic(loadLocationContactDrawer, { ssr: false });
function preloadDrawers() {
  void loadInteractiveDrawer();
  void loadLocationContactDrawer();
}

const MAX_TEXTAREA_HEIGHT_PX = 144; // ~6 lines, then scroll

const VALID_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'video/mp4'];
const ATTACHMENT_ACCEPT = VALID_ATTACHMENT_TYPES.join(',');
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

// Outgoing typing indicators are throttled to one per 4s (WhatsApp typing
// lasts ~25s, Telegram ~5s, so this keeps it alive without spamming).
const TYPING_THROTTLE_MS = 4_000;

// Curated quick-insert grid; deliberately a static list, no emoji library.
const QUICK_EMOJI = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '🥰', '😘',
  '😎', '🤩', '🥳', '😇', '🙂', '🙃', '😉', '😌',
  '🤔', '🤨', '😅', '😬', '🙄', '😴', '🤤', '😷',
  '😢', '😭', '😡', '🤬', '😱', '🤯', '🥺', '😳',
  '👍', '👎', '👏', '🙌', '🙏', '🤝', '💪', '✌️',
  '👌', '🤞', '🫶', '❤️', '🔥', '✨', '🎉', '🎊',
  '💯', '✅', '❌', '⚡', '💡', '📌', '🚀', '⭐',
  '😺', '🤖', '💀', '👀', '🤷', '🤦', '💬', '☕',
];

const attachmentKind = (file: File): 'image' | 'video' | 'file' =>
  file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'file';

const sentAttachmentLabel = (file: File): string => {
  const kind = attachmentKind(file);
  return kind === 'image' ? 'Enviou uma imagem' : kind === 'video' ? 'Enviou um vídeo' : 'Enviou um arquivo';
};

interface StagedAttachment {
  file: File;
  previewUrl: string;
}

export function Composer({
  conversation,
  replyingTo,
  onCancelReply,
  addOptimistic,
  removeOptimistic,
  refreshHead,
  patchConversation,
  messages,
  messagesLoading,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [noteMode, setNoteMode] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const { data: leads } = useLeads();
  const noteLead = isGroupConversation(conversation) ? undefined : leads?.find((lead) => lead.account_id === conversation.accountId && lead.conversation_id === conversation.id);
  const internalNote = noteMode && !!noteLead;
  const addNote = useAddNote(noteLead?.id ?? '');
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<StagedAttachment | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [interactiveOpen, setInteractiveOpen] = useState(false);
  const [sendingInteractive, setSendingInteractive] = useState(false);
  const [extraMode, setExtraMode] = useState<ExtraMode | null>(null);
  // As gavetas só abrem pelo menu de anexo do WhatsApp: o código delas baixa em segundo plano e
  // elas só são montadas na primeira vez que abrem.
  const interactiveMounted = useEverOpened(interactiveOpen);
  const extraMounted = useEverOpened(extraMode !== null);
  const [sendingExtra, setSendingExtra] = useState(false);
  const [sendingTemplate, setSendingTemplate] = useState(false);
  const [sendingCall, setSendingCall] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Limite diário de envio do número (SEND_PACING_LIMITED): hora em que libera de novo.
  const [sendBlockedUntil, setSendBlockedUntil] = useState<number | null>(null);
  const [sendBlockedMessage, setSendBlockedMessage] = useState<string | null>(null);

  // Respostas salvas: atalho "/" no texto abre a lista, filtrada pelo que vem depois da barra.
  const [showReplies, setShowReplies] = useState(false);
  const [slashFilter, setSlashFilter] = useState<string | null>(null);
  const { data: savedReplies = [] } = useSavedReplies();
  const repliesDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sendBlockedUntil) return;
    const ms = sendBlockedUntil - Date.now();
    if (ms <= 0) {
      setSendBlockedUntil(null);
      setSendBlockedMessage(null);
      return;
    }
    const t = setTimeout(() => {
      setSendBlockedUntil(null);
      setSendBlockedMessage(null);
    }, ms);
    return () => clearTimeout(t);
  }, [sendBlockedUntil]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastTypingSentRef = useRef(0);
  const dragDepthRef = useRef(0);
  // Mirror of `attachment` for stable callbacks + unmount cleanup.
  const attachmentRef = useRef<StagedAttachment | null>(null);
  attachmentRef.current = attachment;

  const platform = conversation.platform;
  const unofficial = isUnofficialAccount(conversation.accountId);
  const canAttach = supportsAttachments(platform);
  const whatsapp = isWhatsApp(platform);
  useIdlePreload(preloadDrawers, whatsapp);

  // Outside WhatsApp's 24h customer-care window only approved templates are
  // deliverable, so the whole composer row swaps for the template picker.
  const outside24h = !unofficial && isWhatsAppOutside24h({ platform, messages, messagesLoading });
  const template = useTemplateComposer({
    accountId: conversation.accountId,
    enabled: outside24h,
  });

  // Revoke the staged preview URL on unmount (remove/replace/send revoke it
  // inline via clearAttachment/stageAttachment).
  useEffect(
    () => () => {
      if (attachmentRef.current) URL.revokeObjectURL(attachmentRef.current.previewUrl);
    },
    [],
  );

  const clearAttachment = useCallback(() => {
    const prev = attachmentRef.current;
    if (prev) URL.revokeObjectURL(prev.previewUrl);
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  // Validate + stage a file as the pending attachment. Shared by the file
  // picker and drag-and-drop. The unofficial (OpenWA) channel sends any file
  // type as a document, so it skips the image/video allow-list.
  const stageAttachment = useCallback(
    (file: File) => {
      if (!unofficial && !VALID_ATTACHMENT_TYPES.includes(file.type)) {
        toast.error('Somente imagens JPEG, PNG e GIF e vídeos MP4 são aceitos');
        return;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error('O arquivo deve ter menos de 25 MB');
        return;
      }
      const prev = attachmentRef.current;
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      setAttachment({ file, previewUrl: URL.createObjectURL(file) });
    },
    [unofficial],
  );

  // Drag-and-drop anywhere over the thread: depth-counted enter/leave so
  // nested elements don't flicker the overlay, drop stages the file.
  const dropEnabled = canAttach && !outside24h && !internalNote;
  useEffect(() => {
    if (!dropEnabled) return;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Arquivos');
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current += 1;
      setDragging(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current -= 1;
      if (dragDepthRef.current <= 0) {
        dragDepthRef.current = 0;
        setDragging(false);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault(); // allow dropping
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) stageAttachment(file);
    };
    document.addEventListener('dragenter', onDragEnter);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragenter', onDragEnter);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
      dragDepthRef.current = 0;
      setDragging(false);
    };
  }, [dropEnabled, stageAttachment]);

  // Fecha a lista de respostas salvas ao clicar fora dela.
  useEffect(() => {
    if (!showReplies) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (repliesDropdownRef.current && !repliesDropdownRef.current.contains(e.target as Node)) {
        setShowReplies(false);
        setSlashFilter(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showReplies]);

  const filteredReplies = (): SavedReply[] => {
    if (slashFilter === null || slashFilter === '') return savedReplies;
    const query = slashFilter.toLowerCase();
    return savedReplies.filter(
      (r) => r.shortcut?.toLowerCase().startsWith(query) || r.title.toLowerCase().includes(query),
    );
  };

  const insertSavedReply = (reply: SavedReply) => {
    setText(slashFilter !== null ? reply.content : text ? `${text}${reply.content}` : reply.content);
    setShowReplies(false);
    setSlashFilter(null);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const resetHeight = () => {
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  // Let the contact see "typing…" while composing. Fire-and-forget; failures
  // are silent.
  const notifyTyping = () => {
    if (!supportsTyping(platform)) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < TYPING_THROTTLE_MS) return;
    lastTypingSentRef.current = now;
    void apiFetch(`/api/conversations/${encodeURIComponent(conversation.id)}/typing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: conversation.accountId }),
    }).catch(() => {});
  };

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + emoji + text.slice(end));
    setEmojiOpen(false);
    // Restore focus + put the cursor after the inserted emoji once React
    // commits the new value.
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const postJson = (body: Record<string, unknown>) =>
    apiFetch(`/api/conversations/${encodeURIComponent(conversation.id)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const postFormData = (form: FormData) =>
    apiFetch(`/api/conversations/${encodeURIComponent(conversation.id)}/messages`, {
      method: 'POST',
      body: form,
    });

  // Shared optimistic send: append the stub, POST, then on success pull the
  // persisted message into the head (the stub is matched and dropped on merge)
  // and bump the conversation row; on failure roll back + toast.
  const runSend = async ({
    stub,
    request,
    preview,
    errorMessage,
    onError,
    setBusy,
  }: {
    stub: Message;
    request: () => Promise<unknown>;
    preview: string;
    errorMessage: string;
    onError?: () => void;
    setBusy?: (busy: boolean) => void;
  }): Promise<boolean> => {
    addOptimistic(stub);
    setBusy?.(true);
    try {
      await request();
      await refreshHead();
      // Deterministic stub removal: the head now contains the persisted
      // message, so drop the stub explicitly (the text-matching suppression in
      // merge stays as a safety net for other code paths, but template /
      // location / contact sends don't reliably match on text).
      removeOptimistic(stub.id);
      patchConversation?.(conversation.id, {
        lastMessage: preview,
        updatedTime: new Date().toISOString(),
      });
      return true;
    } catch (err) {
      removeOptimistic(stub.id);
      onError?.();
      if (err instanceof ApiError && err.code === 'SEND_PACING_LIMITED' && err.retryAfter) {
        setSendBlockedUntil(Date.now() + err.retryAfter * 1000);
        setSendBlockedMessage(err.message);
      }
      toast.error(err instanceof ApiError ? err.message : errorMessage);
      return false;
    } finally {
      setBusy?.(false);
    }
  };

  // Text and/or staged attachment.
  const send = async () => {
    const message = text.trim();
    const staged = attachment;
    if ((!message && !staged) || sending || sendBlockedUntil) return;

    const replyToId = supportsReply(platform) ? replyingTo?.id : undefined;
    const stub = makeOptimisticMessage({
      conversation,
      overrides: {
        message,
        ...(replyToId ? { metadata: { quotedMessageId: replyToId } } : {}),
        ...(staged
          ? {
              attachments: [
                {
                  id: `temp-att-${Date.now()}`,
                  // Reuse the staged preview URL (no second object URL to
                  // leak); it's revoked below only once the send succeeds.
                  type: attachmentKind(staged.file),
                  url: staged.previewUrl,
                },
              ],
            }
          : {}),
      },
    });

    setText('');
    resetHeight();
    onCancelReply();
    // Hide the staged chip but do NOT revoke the preview URL: the stub still
    // renders it, and a failed send restores the attachment instead of
    // destroying it.
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    // The guard above ensures at least one of message / staged is present.
    const preview = message ? `Você: ${message}` : staged ? sentAttachmentLabel(staged.file) : '';
    const ok = await runSend({
      stub,
      request: () => {
        if (staged) {
          const form = new FormData();
          form.append('accountId', conversation.accountId);
          if (message) form.append('message', message);
          form.append('attachment', staged.file);
          if (replyToId) form.append('replyTo', replyToId);
          return postFormData(form);
        }
        return postJson({
          accountId: conversation.accountId,
          message,
          ...(replyToId ? { replyTo: replyToId } : {}),
        });
      },
      preview,
      errorMessage: 'Não foi possível enviar a mensagem',
      onError: () => {
        setText(message);
        // Restore the staged attachment (unless the user already staged a new
        // one mid-send); its preview URL was never revoked on this path.
        if (staged && !attachmentRef.current) setAttachment(staged);
      },
      setBusy: setSending,
    });
    // Stub and chip are both gone now; the preview object URL has no consumer.
    if (ok && staged) URL.revokeObjectURL(staged.previewUrl);
  };

  // Recorded voice note: multipart with voiceNote flag so the server
  // transcodes MediaRecorder output to a WhatsApp-native container.
  const sendVoiceNote = (file: File) => {
    const stubUrl = URL.createObjectURL(file);
    const stub = makeOptimisticMessage({
      conversation,
      overrides: {
        attachments: [{ id: `temp-att-${Date.now()}`, type: 'audio', url: stubUrl }],
      },
    });
    void runSend({
      stub,
      request: () => {
        const form = new FormData();
        form.append('accountId', conversation.accountId);
        form.append('attachment', file);
        form.append('voiceNote', 'true');
        return postFormData(form);
      },
      preview: 'Mensagem de voz',
      errorMessage: 'Não foi possível enviar a mensagem de voz',
      setBusy: setSending,
      // The stub is removed on both outcomes; its object URL has no consumer.
    }).finally(() => URL.revokeObjectURL(stubUrl));
  };

  // Interactive message (buttons / list / CTA / flow / location request /
  // call button) built in the drawer.
  const sendInteractive = async (payload: InteractiveSendPayload) => {
    const stub = makeOptimisticMessage({
      conversation,
      overrides: {
        message: payload.preview,
        metadata: { waInteractive: payload.optimisticMeta },
      },
    });
    const ok = await runSend({
      stub,
      request: () => postJson({ accountId: conversation.accountId, ...payload.body }),
      preview: payload.preview,
      errorMessage: 'Não foi possível enviar a mensagem interativa',
      setBusy: setSendingInteractive,
    });
    if (ok) setInteractiveOpen(false);
  };

  // Location pin / contact card built in the drawer.
  const sendExtra = async (payload: ExtraSendPayload) => {
    const stub = makeOptimisticMessage({
      conversation,
      overrides: { metadata: payload.optimisticMeta },
    });
    const ok = await runSend({
      stub,
      request: () => postJson({ accountId: conversation.accountId, ...payload.body }),
      preview: payload.preview,
      errorMessage: 'Não foi possível enviar',
      setBusy: setSendingExtra,
    });
    if (ok) setExtraMode(null);
  };

  // Approved template (the only deliverable outside the 24h window).
  const sendTemplate = async () => {
    const payload = template.buildPayload();
    if (!payload || sendingTemplate) return;
    const preview = template.previewBody;
    const ok = await runSend({
      stub: makeOptimisticMessage({ conversation, overrides: { message: preview } }),
      request: () =>
        postJson({
          accountId: conversation.accountId,
          template: { type: 'generic', elements: [payload] },
        }),
      preview,
      errorMessage: 'Não foi possível enviar o template',
      setBusy: setSendingTemplate,
    });
    if (ok) template.reset();
  };

  // Link de chamada (só no WhatsApp Business/OpenWA): gera o link e manda como texto na conversa.
  const sendCallLink = async (type: 'audio' | 'video') => {
    if (sendingCall) return;
    setSendingCall(true);
    try {
      const res = await apiFetch<{ data: { link: string } }>(
        `/api/conversations/${encodeURIComponent(conversation.id)}/calls`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountId: conversation.accountId, type }),
        },
      );
      const label = type === 'video' ? '📹 Chamada de vídeo' : '📞 Chamada de voz';
      const message = `${label}: ${res.data.link}`;
      await runSend({
        stub: makeOptimisticMessage({ conversation, overrides: { message } }),
        request: () => postJson({ accountId: conversation.accountId, message }),
        preview: `Você: ${message}`,
        errorMessage: 'Não foi possível enviar o link de chamada',
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Não foi possível gerar o link de chamada');
    } finally {
      setSendingCall(false);
    }
  };

  const busy = sending || recordingVoice || sendingInteractive || sendingExtra || sendingTemplate || sendingCall || addNote.isPending;
  const modeBar = noteLead ? (
    <div role="group" aria-label="Modo de composição" className="flex items-center gap-2">
      <button type="button" disabled={busy} aria-pressed={!internalNote} onClick={() => setNoteMode(false)} className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', !internalNote && 'bg-[var(--chat-input)] text-foreground')}>
        <MessageSquare className="size-3.5" /> Mensagem
      </button>
      <button type="button" disabled={busy} aria-pressed={internalNote} onClick={() => setNoteMode(true)} className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', internalNote && 'bg-[var(--inbox-selected)] text-primary')}>
        <StickyNote className="size-3.5" /> Nota interna
      </button>
      {!outside24h && !internalNote && <span className="ml-auto hidden text-[11px] text-muted-foreground lg:inline">Enter para enviar · Shift + Enter para nova linha</span>}
    </div>
  ) : null;

  if (internalNote && noteLead) {
    return (
      <footer className="flex-none space-y-2 border-t border-[var(--chat-border)] bg-[var(--chat-surface)] p-3 md:px-5">
        {modeBar}
        <form
          className="space-y-2 rounded-xl border border-[var(--inbox-selected-border)] bg-[var(--inbox-selected)] p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!noteDraft.trim() || addNote.isPending) return;
            addNote.mutate(noteDraft, { onSuccess: () => { setNoteDraft(''); toast.success('Nota interna salva'); } });
          }}
        >
          <p className="text-xs text-muted-foreground">Visível no CRM para a equipe autorizada. Não é enviada ao contato.</p>
          <Textarea value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} aria-label="Nota interna" placeholder="Escreva uma nota sobre o atendimento…" rows={2} disabled={addNote.isPending} className="resize-none bg-[var(--chat-surface)]" />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!noteDraft.trim() || addNote.isPending}>{addNote.isPending && <Loader2 className="size-4 animate-spin" />} Salvar nota</Button>
          </div>
        </form>
      </footer>
    );
  }

  if (outside24h) {
    return (
      <footer className="flex-none space-y-2 border-t border-[var(--chat-border)] bg-[var(--chat-surface)] p-3 md:px-5">
        {modeBar}
        <div className="space-y-3 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-warning-bg)] p-3">
          <p className="text-xs text-[var(--chat-warning-fg)]">
            Já se passaram mais de 24 horas desde a última mensagem deste contato. O WhatsApp só
            entrega templates aprovados agora. Escolha um para falar com ele.
          </p>
          <TemplateFields composer={template} />
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => void sendTemplate()}
              disabled={!template.canSend || sendingTemplate}
            >
              {sendingTemplate && <Loader2 className="size-4 animate-spin" />}
              Enviar template
            </Button>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="flex-none space-y-2 border-t border-[var(--chat-border)] bg-[var(--chat-surface)] p-3 md:px-5">
      {modeBar}
      {/* Drop overlay: purely visual; the document-level listeners do the work. */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80">
          <div className="rounded-xl border-2 border-dashed border-primary bg-[var(--chat-surface)] px-8 py-6 text-sm font-medium">
            Solte para anexar
          </div>
        </div>
      )}

      {replyingTo && !recordingVoice && (
        <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-lg border-l-2 border-primary bg-muted/60 px-3 py-1.5">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium">
              Respondendo a{' '}
              {replyingTo.direction === 'outgoing'
                ? 'você mesmo'
                : conversation.participantName || replyingTo.senderName || 'contato'}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {messagePreviewText(replyingTo)}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            title="Cancelar resposta"
            aria-label="Cancelar resposta"
            className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Staged attachment preview chip */}
      {attachment && !recordingVoice && (
        <div className="mx-auto max-w-2xl">
          <div className="relative inline-block">
            {attachment.file.type.startsWith('video/') ? (
              <video
                src={attachment.previewUrl}
                className="max-h-24 rounded-lg border border-[var(--chat-border)]"
                controls
              />
            ) : attachment.file.type.startsWith('image/') ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={attachment.previewUrl}
                alt="Prévia do anexo"
                className="max-h-24 rounded-lg border border-[var(--chat-border)]"
              />
            ) : (
              <div className="flex max-w-56 items-center gap-2 rounded-lg border border-[var(--chat-border)] bg-muted px-3 py-2 text-sm">
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{attachment.file.name}</span>
              </div>
            )}
            <button
              type="button"
              onClick={clearAttachment}
              title="Remover anexo"
              aria-label="Remover anexo"
              className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-destructive text-white hover:bg-destructive/90"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      {canAttach && (
        <input
          ref={fileInputRef}
          type="file"
          accept={unofficial ? undefined : ATTACHMENT_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) stageAttachment(file);
          }}
        />
      )}

      <div className="mx-auto flex max-w-2xl items-end gap-2">
        {/* While recording a voice note, the recorder takes over the whole
            bar; the text input + other controls collapse. */}
        {!recordingVoice && (
          <div className="relative flex-1">
            <Textarea
              ref={textareaRef}
              value={text}
              rows={1}
              onChange={(e) => {
                const value = e.target.value;
                setText(value);
                // Auto-grow up to the cap, then scroll.
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
                if (value.trim()) notifyTyping();

                // "/" no começo e sem espaço ainda: filtra as respostas salvas por esse texto.
                if (value.startsWith('/') && !value.includes(' ')) {
                  setSlashFilter(value.slice(1));
                  setShowReplies(true);
                } else if (slashFilter !== null) {
                  setSlashFilter(null);
                  setShowReplies(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && showReplies) {
                  e.preventDefault();
                  setShowReplies(false);
                  setSlashFilter(null);
                  return;
                }
                // Enter sends; Shift+Enter inserts a newline (textarea default).
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (showReplies) {
                    const filtered = filteredReplies();
                    if (filtered.length === 1) {
                      insertSavedReply(filtered[0]);
                      return;
                    }
                  }
                  void send();
                }
              }}
              placeholder="Digite uma mensagem…"
              aria-label="Mensagem"
              className="max-h-36 min-h-0 w-full resize-none rounded-lg border border-input bg-background px-4 py-2.5 text-base shadow-none field-sizing-fixed focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
            />

            {showReplies && (
              <div
                ref={repliesDropdownRef}
                className="absolute bottom-full left-0 z-50 mb-1 max-h-60 w-full overflow-y-auto rounded-lg border border-border bg-popover shadow-lg"
              >
                {filteredReplies().length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">Nenhuma resposta salva</div>
                ) : (
                  filteredReplies().map((reply) => (
                    <button
                      key={reply.id}
                      type="button"
                      onClick={() => insertSavedReply(reply)}
                      className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-accent transition-colors"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-medium">{reply.title}</span>
                        {reply.shortcut && (
                          <span className="text-[10px] text-muted-foreground font-mono">/{reply.shortcut}</span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground line-clamp-1">{reply.content}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {!recordingVoice && (
          <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                title="Inserir emoji"
                aria-label="Inserir emoji"
                className="size-10 shrink-0 rounded-lg bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <SmilePlus className="size-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" side="top" className="w-auto p-2">
              <div className="grid grid-cols-8 gap-0.5">
                {QUICK_EMOJI.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => insertEmoji(emoji)}
                    className="flex size-8 items-center justify-center rounded-md text-lg hover:bg-muted"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}

        {/* Attach: WhatsApp gets a menu (media, file, location, contact,
            interactive); other attachment-capable platforms open the file
            picker directly. */}
        {!recordingVoice &&
          canAttach &&
          (whatsapp ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={sending}
                  title="Anexar"
                  aria-label="Anexar"
                  className="size-10 shrink-0 rounded-lg bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <Paperclip className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="top" className="w-52">
                <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
                  <ImageIcon className="size-4" /> Foto ou vídeo
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
                  <FileUp className="size-4" /> Arquivo
                </DropdownMenuItem>
                {unofficial ? (
                  <>
                    <DropdownMenuItem disabled={sendingCall} onSelect={() => void sendCallLink('audio')}>
                      <Phone className="size-4" /> Link de chamada de voz
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={sendingCall} onSelect={() => void sendCallLink('video')}>
                      <Phone className="size-4" /> Link de chamada de vídeo
                    </DropdownMenuItem>
                  </>
                ) : (
                  <>
                    <DropdownMenuItem onSelect={() => setExtraMode('location')}>
                      <MapPin className="size-4" /> Localização
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setExtraMode('contact')}>
                      <User className="size-4" /> Contato
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInteractiveOpen(true)}>
                      <MousePointerClick className="size-4" /> Mensagem interativa
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              title="Anexar"
              aria-label="Anexar"
              className="size-10 shrink-0 rounded-lg bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Paperclip className="size-4" />
            </Button>
          ))}

        {whatsapp && (
          <VoiceRecorder
            disabled={sending}
            onRecorded={sendVoiceNote}
            onRecordingChange={setRecordingVoice}
          />
        )}

        {/* Respostas salvas: mesmo atalho do "/", só que por clique. */}
        {!recordingVoice && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setShowReplies((prev) => !prev);
              if (showReplies) setSlashFilter(null);
            }}
            title="Respostas salvas"
            aria-label="Respostas salvas"
            className={cn(
              'size-10 shrink-0 rounded-lg transition-colors',
              showReplies
                ? 'bg-accent text-foreground'
                : 'bg-muted text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <FileText className="size-4" />
          </Button>
        )}

        {!recordingVoice && (
          <Button
            size="icon"
            onClick={() => void send()}
            disabled={(!text.trim() && !attachment) || sending || !!sendBlockedUntil}
            aria-label="Enviar mensagem"
            title={sendBlockedMessage ?? undefined}
            className="size-10 shrink-0 rounded-lg bg-[var(--inbox-action-bg)] text-[var(--inbox-action-fg)] hover:opacity-90"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        )}
      </div>

      {sendBlockedMessage && (
        <p className="border-t border-[var(--chat-border)] bg-[var(--chat-surface)] px-3 py-1.5 text-center text-xs text-destructive">
          {sendBlockedMessage}
        </p>
      )}

      {interactiveMounted && (
      <InteractiveDrawer
        open={interactiveOpen}
        onOpenChange={setInteractiveOpen}
        accountId={conversation.accountId}
        sending={sendingInteractive}
        onSend={(payload) => void sendInteractive(payload)}
      />
      )}
      {extraMounted && (
      <LocationContactDrawer
        mode={extraMode}
        onClose={() => setExtraMode(null)}
        sending={sendingExtra}
        onSend={(payload) => void sendExtra(payload)}
      />
      )}
    </footer>
  );
}

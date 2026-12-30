import { guardConversation } from '@/lib/server/access';
import { humanReplied } from '@/lib/server/flows';
import { recordSent } from '@/lib/server/ledger';
import { openwaListMessages, openwaSendMedia, openwaSendText, openwaSessionIdOf, type OpenwaMediaKind } from '@/lib/server/openwa';
import {
  forwardMultipart,
  hasApiKey,
  jsonWithUpstreamHeaders,
  missingKeyResponse,
  proxy,
  zernioFetch,
} from '@/lib/server/zernio';
import { createClient } from '@/lib/supabase/server';
import { friendlyUsageError, kindOfSendBody, type LedgerKind } from '@/lib/usage';

type Ctx = { params: Promise<{ conversationId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'read', req);
  if (denied) return denied;

  const url = new URL(req.url);
  const openwaSession = openwaSessionIdOf(url.searchParams.get('accountId') ?? '');
  if (openwaSession) {
    const sortOrder = url.searchParams.get('sortOrder') === 'desc' ? 'desc' : 'asc';
    const limit = Number(url.searchParams.get('limit')) || undefined;
    const messages = await openwaListMessages(openwaSession, conversationId, { limit, sortOrder });
    return Response.json({ messages });
  }

  return proxy({
    req,
    path: `/v1/inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
    query: ['accountId', 'limit', 'cursor', 'sortOrder'],
  });
}

/** Tipo do gateway a partir do mime do arquivo enviado (voiceNote força áudio em PTT). */
function openwaMediaKind(mimeType: string): OpenwaMediaKind {
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
}

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request, ctx: Ctx) {
  if (!hasApiKey()) return missingKeyResponse();
  const { conversationId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'send', req);
  if (denied) return denied;
  const path = `/v1/inbox/conversations/${encodeURIComponent(conversationId)}/messages`;

  let upstream: Response;
  let kind: LedgerKind = 'text';
  let accountId: string | null = null;

  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    // Precisa olhar o accountId antes de decidir pra quem mandar; um clone preserva o corpo
    // original intacto para o encaminhamento cru à Zernio, se não for uma instância do OpenWA.
    let openwaSession: string | null = null;
    let form: FormData | null = null;
    try {
      form = await req.clone().formData();
      const id = form.get('accountId');
      openwaSession = typeof id === 'string' ? openwaSessionIdOf(id) : null;
    } catch {
      // Corpo multipart inválido: segue para o encaminhamento cru, que fará sua própria validação.
    }

    if (openwaSession && form) {
      accountId = form.get('accountId') as string;
      const file = form.get('attachment');
      if (!(file instanceof File)) {
        return Response.json({ error: 'Anexo ausente.', code: 'invalid_field_value' }, { status: 400 });
      }
      const message = form.get('message');
      const voiceNote = form.get('voiceNote') === 'true';
      kind = 'media';
      const sent = await openwaSendMedia(
        openwaSession,
        conversationId,
        voiceNote ? 'audio' : openwaMediaKind(file.type),
        file,
        { caption: typeof message === 'string' ? message : undefined, ptt: voiceNote },
      );
      if (!sent.ok) {
        return Response.json(
          { error: sent.error, code: sent.code ?? 'upstream_error', retryAfterSeconds: sent.retryAfterSeconds },
          { status: sent.status },
        );
      }
      await recordSent(await createClient(), {
        messageId: sent.messageId,
        accountId,
        conversationId,
        kind,
      });
      return Response.json({ data: { messageId: sent.messageId } });
    }

    upstream = await forwardMultipart({ req, path });
    kind = 'media';
  } else {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { error: 'Corpo JSON inválido', code: 'invalid_field_value' },
        { status: 400 },
      );
    }
    kind = kindOfSendBody(body);
    const id = (body as { accountId?: unknown } | null)?.accountId;
    accountId = typeof id === 'string' ? id : null;

    const openwaSession = accountId ? openwaSessionIdOf(accountId) : null;
    if (openwaSession) {
      const text = (body as { message?: unknown } | null)?.message;
      if (typeof text !== 'string' || !text.trim()) {
        return Response.json(
          { error: 'Só texto é suportado no WhatsApp Business por enquanto.', code: 'invalid_field_value' },
          { status: 400 },
        );
      }
      const sent = await openwaSendText(openwaSession, conversationId, text);
      if (!sent.ok) {
        return Response.json(
          { error: sent.error, code: sent.code ?? 'upstream_error', retryAfterSeconds: sent.retryAfterSeconds },
          { status: sent.status },
        );
      }
      await recordSent(await createClient(), {
        messageId: sent.messageId,
        accountId,
        conversationId,
        kind,
      });
      return Response.json({ data: { messageId: sent.messageId } });
    }

    upstream = await zernioFetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const text = await upstream.text();
  const json = parseJson(text);

  if (!upstream.ok) {
    const friendly = friendlyUsageError(upstream.status, typeof json?.code === 'string' ? json.code : undefined);
    if (json) return jsonWithUpstreamHeaders(friendly ? { ...json, error: friendly } : json, upstream);
    return new Response(text, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'text/plain' },
    });
  }

  const db = await createClient();
  await humanReplied(db, accountId ?? new URL(req.url).searchParams.get('accountId'), conversationId);

  // Enviado: entra no livro-caixa (só metadados) para o contador de consumo.
  const data = json?.data as { messageId?: unknown } | undefined;
  if (typeof data?.messageId === 'string' && data.messageId) {
    await recordSent(db, {
      messageId: data.messageId,
      accountId,
      conversationId,
      kind,
    });
  }

  if (json) return jsonWithUpstreamHeaders(json, upstream);
  return new Response(text, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}

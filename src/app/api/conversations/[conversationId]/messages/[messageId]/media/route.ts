import { guardConversation } from '@/lib/server/access';
import { openwaFetchMedia, openwaSessionIdOf } from '@/lib/server/openwa';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 50 * 1024 * 1024;
/** Só estes tipos abrem na própria página; o resto é sempre download. */
const INLINE = /^(image\/(jpeg|png|gif|webp|bmp)|video\/(mp4|webm|quicktime|3gpp)|audio\/(mpeg|mp4|ogg|aac|wav|webm))$/;

type Ctx = { params: Promise<{ conversationId: string; messageId: string }> };

/** Pedaço pedido pelo cabeçalho Range (o iPhone só toca áudio e vídeo assim). */
function byteRange(header: string | null, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

/** Foto, áudio, vídeo ou documento de uma conversa da API não oficial (a chave fica no servidor). */
export async function GET(req: Request, ctx: Ctx) {
  const { conversationId, messageId } = await ctx.params;
  const denied = await guardConversation(conversationId, 'read', req);
  if (denied) return denied;

  const url = new URL(req.url);
  const session = openwaSessionIdOf(url.searchParams.get('accountId') ?? '');
  const dots = (v: string) => v === '.' || v === '..';
  if (!session || !/^[\w-]+$/.test(session) || dots(conversationId) || dots(messageId)) {
    return Response.json({ error: 'Arquivo não encontrado.' }, { status: 404 });
  }

  const upstream = await openwaFetchMedia(session, conversationId, messageId);
  if (!upstream.ok) {
    return Response.json({ error: 'Arquivo não está mais disponível.' }, { status: upstream.status === 404 ? 404 : 502 });
  }
  if (Number(upstream.headers.get('content-length') ?? 0) > MAX_BYTES) {
    return Response.json({ error: 'Arquivo grande demais para abrir aqui.' }, { status: 413 });
  }
  const bytes = new Uint8Array(await upstream.arrayBuffer());

  const type = (upstream.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const inline = INLINE.test(type);
  const name = (url.searchParams.get('name') ?? 'arquivo').replace(/[\r\n"\\/]/g, ' ').slice(0, 120);
  const headers = new Headers({
    'content-type': inline ? type : 'application/octet-stream',
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, max-age=86400',
    'accept-ranges': 'bytes',
  });

  const range = byteRange(req.headers.get('range'), bytes.length);
  const body = range ? bytes.subarray(range.start, range.end + 1) : bytes;
  if (range) headers.set('content-range', `bytes ${range.start}-${range.end}/${bytes.length}`);
  headers.set('content-length', String(body.length));
  // Em fluxo: a resposta inteira de uma vez estouraria o limite da Vercel em vídeos.
  return new Response(new Blob([body as BlobPart]).stream(), { status: range ? 206 : 200, headers });
}

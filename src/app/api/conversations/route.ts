import { CRM_PLATFORMS } from '@/lib/capabilities';
import { guardSend, visibleConversationIds } from '@/lib/server/access';
import { fetchMessageAccounts, readSettings } from '@/lib/server/settings';
import {
  forwardQuery,
  hasApiKey,
  jsonWithUpstreamHeaders,
  missingKeyResponse,
  passthrough,
  proxy,
  zernioFetch,
} from '@/lib/server/zernio';

export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();

  const qs = forwardQuery(req, ['platform', 'accountId', 'status', 'sortOrder', 'limit', 'cursor']);
  // Este CRM só mostra WhatsApp: ignora qualquer outro canal pedido na URL.
  const params = new URLSearchParams(qs);
  const requested = params.get('platform');
  if (requested && !(CRM_PLATFORMS as string[]).includes(requested)) {
    return Response.json({ data: [], pagination: { hasMore: false } });
  }
  params.set('platform', CRM_PLATFORMS[0]);
  const upstream = await zernioFetch(`/v1/inbox/conversations?${params.toString()}`);
  if (!upstream.ok) return passthrough(upstream);

  // Quem só vê os próprios leads recebe apenas as conversas desses leads.
  const visible = await visibleConversationIds();
  if (visible instanceof Response) return visible;
  const onlyVisible = <T extends { id?: string }>(rows: T[]): T[] =>
    visible ? rows.filter((c) => typeof c.id === 'string' && visible.has(c.id)) : rows;

  // With an explicit accountId the caller already scoped the result; otherwise
  // apply the cookie-selected account set server-side.
  if (new URL(req.url).searchParams.has('accountId')) {
    if (!visible) return passthrough(upstream);
    const scoped = (await upstream.json()) as { data?: { id?: string }[] };
    return jsonWithUpstreamHeaders({ ...scoped, data: onlyVisible(scoped.data ?? []) }, upstream);
  }

  const result = await fetchMessageAccounts();
  if (result instanceof Response) return result;
  const { selectedAccountIds } = readSettings({
    accounts: result.accounts,
    cookieHeader: req.headers.get('cookie'),
  });
  const selected = new Set(selectedAccountIds);

  const body = (await upstream.json()) as { data?: { id?: string; accountId?: string }[] };
  const data = onlyVisible(
    (body.data ?? []).filter((c) => typeof c.accountId === 'string' && selected.has(c.accountId)),
  );
  // Spread preserves pagination and meta (incl. meta.failedAccounts) as-is.
  return jsonWithUpstreamHeaders({ ...body, data }, upstream);
}

export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const denied = await guardSend();
  if (denied) return denied;
  return proxy({ req, path: '/v1/inbox/conversations', method: 'POST', jsonBody: true });
}

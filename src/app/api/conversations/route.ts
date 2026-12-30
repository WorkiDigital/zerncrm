import { CRM_PLATFORMS, isCrmPlatform } from '@/lib/capabilities';
import { canSeeChannel, seesAllChannels } from '@/lib/crm-access';
import { getAccess, guardSend, visibleConversationIds } from '@/lib/server/access';
import { readBlocklist } from '@/lib/server/form-leads';
import { isBlocked } from '@/lib/blocklist';
import { openwaConfigured, openwaListConversations, openwaSessionIdOf } from '@/lib/server/openwa';
import { hiddenGroupSessions } from '@/lib/server/openwa-prefs';
import { createClient } from '@/lib/supabase/server';
import { fetchMessageAccounts, onlyOpenwaStored, readSettings } from '@/lib/server/settings';
import type { Conversation } from '@/lib/types';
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
  const startedAt = Date.now();
  const res = await listConversations(req);
  console.info(`tempo api/conversations ${Date.now() - startedAt}ms (${res.status})`);
  return res;
}

async function listConversations(req: Request): Promise<Response> {
  if (!hasApiKey()) return missingKeyResponse();

  const qs = forwardQuery(req, ['platform', 'accountId', 'status', 'sortOrder', 'limit', 'cursor']);
  // Este CRM mostra só WhatsApp e Instagram: qualquer outro canal pedido na URL volta vazio.
  // Sem canal pedido, a Zernio devolve todos e o filtro abaixo deixa só os do CRM.
  const params = new URLSearchParams(qs);
  const requested = params.get('platform');
  if (requested && !(CRM_PLATFORMS as string[]).includes(requested)) {
    return Response.json({ data: [], pagination: { hasMore: false } });
  }
  // Cada pessoa só recebe os canais que o admin liberou para ela.
  const access = await getAccess();
  if (access instanceof Response) return access;
  const { member } = access;
  if (requested && !canSeeChannel(member, requested)) {
    return Response.json({ data: [], pagination: { hasMore: false } });
  }

  // Canal WhatsApp Business (OpenWA, não oficial): não passa pela Zernio, é consultado à parte.
  const requestedAccountId = params.get('accountId');
  const requestedOpenwaSession = requestedAccountId ? openwaSessionIdOf(requestedAccountId) : null;
  if (requestedOpenwaSession) {
    if (!canSeeChannel(member, 'whatsapp')) return Response.json({ data: [], pagination: { hasMore: false } });
    const visible = await visibleConversationIds();
    if (visible instanceof Response) return visible;
    const db = await createClient();
    const [blocked, hidden] = await Promise.all([readBlocklist(db), hiddenGroupSessions(db)]);
    const hideGroups = hidden.has(requestedOpenwaSession);
    const conversations = (await openwaListConversations(requestedOpenwaSession, { background: true, hideGroups })).filter(
      (c) =>
        !isBlocked(blocked, c.participantUsername, c.updatedTime) &&
        (!visible || visible.has(c.id)),
    );
    return Response.json({ data: conversations, pagination: { hasMore: false } });
  }

  // Sem accountId, as contas dizem o que foi selecionado. Se for só OpenWA, a Zernio nem é consultada.
  const scopedByAccount = new URL(req.url).searchParams.has('accountId');
  let result: Awaited<ReturnType<typeof fetchMessageAccounts>> | null = null;
  let selected = new Set<string>();
  let needsZernio = true;
  const askZernio = () => zernioFetch(`/v1/inbox/conversations?${params.toString()}`);
  let early: ReturnType<typeof askZernio> | null = null;
  if (!scopedByAccount) {
    const cookie = req.headers.get('cookie');
    // Em paralelo com as contas, a não ser que o cookie indique que só há OpenWA marcado.
    if (!onlyOpenwaStored(cookie)) {
      early = askZernio();
      early.catch(() => {});
    }
    result = await fetchMessageAccounts();
    if (result instanceof Response) return result;
    selected = new Set(readSettings({ accounts: result.accounts, cookieHeader: cookie }).selectedAccountIds);
    needsZernio = [...selected].some((id) => openwaSessionIdOf(id) === null);
  }
  const upstream = needsZernio ? await (early ?? askZernio()) : null;
  if (upstream && !upstream.ok) return passthrough(upstream);

  // Quem só vê os próprios leads recebe apenas as conversas desses leads.
  const visible = await visibleConversationIds();
  if (visible instanceof Response) return visible;
  // Telefones excluídos de propósito (lista de bloqueio) não aparecem na lista.
  const blocked = await readBlocklist(await createClient());
  const onlyVisible = <
    T extends { id?: string; platform?: string; participantUsername?: string | null; updatedTime?: string | null },
  >(
    rows: T[],
  ): T[] =>
    rows.filter(
      (c) =>
        isCrmPlatform(c.platform) &&
        canSeeChannel(member, c.platform) &&
        // A lista de bloqueio é de telefones: vale só para o WhatsApp, e só até a pessoa escrever de novo.
        !(c.platform === 'whatsapp' && isBlocked(blocked, c.participantUsername, c.updatedTime)) &&
        (!visible || (typeof c.id === 'string' && visible.has(c.id))),
    );

  // With an explicit accountId the caller already scoped the result; otherwise
  // apply the cookie-selected account set server-side.
  if (scopedByAccount && upstream) {
    if (requested && !visible && blocked.size === 0 && seesAllChannels(member)) return passthrough(upstream);
    const scoped = (await upstream.json()) as {
      data?: { id?: string; platform?: string; participantUsername?: string | null; updatedTime?: string | null }[];
    };
    return jsonWithUpstreamHeaders({ ...scoped, data: onlyVisible(scoped.data ?? []) }, upstream);
  }

  const body = upstream
    ? ((await upstream.json()) as {
        data?: { id?: string; accountId?: string; platform?: string; participantUsername?: string | null }[];
      })
    : { data: [], pagination: { hasMore: false } };
  let data: unknown[] = onlyVisible(
    (body.data ?? []).filter((c) => typeof c.accountId === 'string' && selected.has(c.accountId)),
  );

  if (openwaConfigured() && canSeeChannel(member, 'whatsapp')) {
    const openwaSessions = [...selected].map(openwaSessionIdOf).filter((id): id is string => id !== null);
    const hidden = openwaSessions.length ? await hiddenGroupSessions(await createClient()) : new Set<string>();
    const lists: Conversation[][] = await Promise.all(
      openwaSessions.map((id) => openwaListConversations(id, { background: true, hideGroups: hidden.has(id) })),
    );
    for (const list of lists) data = [...data, ...onlyVisible(list)];
  }

  // Spread preserves pagination and meta (incl. meta.failedAccounts) as-is.
  return upstream ? jsonWithUpstreamHeaders({ ...body, data }, upstream) : Response.json({ ...body, data });
}

export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const denied = await guardSend(req);
  if (denied) return denied;
  return proxy({ req, path: '/v1/inbox/conversations', method: 'POST', jsonBody: true });
}

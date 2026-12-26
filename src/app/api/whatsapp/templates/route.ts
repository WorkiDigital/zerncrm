import { getAccess, platformOfAccount } from '@/lib/server/access';
import { hasApiKey, missingKeyResponse, passthrough, proxy, zernioFetch } from '@/lib/server/zernio';
import { draftPayload, draftProblems, readDraft } from '@/lib/whatsapp/template-draft';

export async function GET(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  return proxy({ req, path: '/v1/whatsapp/templates', query: ['accountId'] });
}

/** Manda um modelo para a análise da Meta. Só administrador; o texto é conferido de novo aqui. */
export async function POST(req: Request) {
  if (!hasApiKey()) return missingKeyResponse();
  const access = await getAccess();
  if (access instanceof Response) return access;
  if (access.member.role !== 'admin') return Response.json({ error: 'Só administradores enviam modelos.' }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { accountId?: unknown; draft?: unknown } | null;
  const accountId = typeof body?.accountId === 'string' ? body.accountId : '';
  const draft = readDraft(body?.draft);
  if (!accountId || !draft) return Response.json({ error: 'Modelo inválido.' }, { status: 400 });
  const problems = draftProblems(draft);
  if (problems.length) return Response.json({ error: problems[0] }, { status: 400 });
  if ((await platformOfAccount(accountId)) !== 'whatsapp') return Response.json({ error: 'Escolha uma conta de WhatsApp.' }, { status: 400 });

  return passthrough(
    await zernioFetch('/v1/whatsapp/templates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(draftPayload(draft, accountId)),
    }),
  );
}

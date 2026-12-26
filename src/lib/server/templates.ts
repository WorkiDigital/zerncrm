import type { ZernioTemplate } from '@/lib/types';
import { draftPayload, type TemplateDraft } from '@/lib/whatsapp/template-draft';
import { zernioFetch } from './zernio';

/** Modelos do WhatsApp na Zernio. Quem chama já conferiu a pessoa, a conta e o texto. */

export const submitTemplate = (accountId: string, draft: TemplateDraft): Promise<Response> =>
  zernioFetch('/v1/whatsapp/templates', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(draftPayload(draft, accountId)),
  });

/** Todos os modelos da conta, ou nulo se a Zernio não respondeu. */
export async function listTemplates(accountId: string): Promise<ZernioTemplate[] | null> {
  const res = await zernioFetch(`/v1/whatsapp/templates?accountId=${encodeURIComponent(accountId)}`);
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as { templates?: ZernioTemplate[]; data?: ZernioTemplate[] } | null;
  return body ? (body.templates ?? body.data ?? []) : null;
}

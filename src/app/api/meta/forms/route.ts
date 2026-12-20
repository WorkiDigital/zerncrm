import { hasApiKey, missingKeyResponse, passthrough, zernioFetch } from '@/lib/server/zernio';
import { createClient } from '@/lib/supabase/server';

const PAGE = 25;
const MAX_PAGES = 4;

interface ZernioForm {
  id?: string;
  name?: string;
  status?: string;
  leads_count?: number;
  created_time?: string;
}

/** Formulários da página da Meta ligada à Zernio, para escolher quais viram card no pipeline. */
export async function GET() {
  if (!hasApiKey()) return missingKeyResponse();
  const db = await createClient();
  const { data: settings } = await db.from('meta_settings').select('account_id').eq('id', true).maybeSingle();
  if (!settings?.account_id) return Response.json({ forms: [] });

  const forms: { id: string; name: string; status: string; leadsCount: number; createdTime: string | null }[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ accountId: settings.account_id as string, limit: String(PAGE) });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`/v1/ads/lead-forms?${params}`);
    if (!res.ok) return passthrough(res);
    const body = (await res.json()) as { forms?: ZernioForm[]; pagination?: { hasMore?: boolean; cursor?: string | null } };
    for (const f of body.forms ?? []) {
      if (!f.id) continue;
      forms.push({
        id: f.id,
        name: f.name ?? f.id,
        status: f.status ?? '',
        leadsCount: f.leads_count ?? 0,
        createdTime: f.created_time ?? null,
      });
    }
    cursor = body.pagination?.cursor ?? null;
    if (!body.pagination?.hasMore || !cursor) break;
  }
  forms.sort((a, b) => (b.createdTime ?? '').localeCompare(a.createdTime ?? ''));
  return Response.json({ forms });
}

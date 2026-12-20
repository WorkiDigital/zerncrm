import { hasApiKey, missingKeyResponse, passthrough, zernioFetch } from '@/lib/server/zernio';
import { createClient } from '@/lib/supabase/server';

const PAGE = 25;
const MAX_PAGES = 4;
const LEAD_PAGE = 100;
const LEAD_PAGES = 8;
const LEAD_DAYS = 90;

type FormItem = { id: string; name: string; status: string; leadsCount: number; createdTime: string | null };

interface ZernioLead {
  formId?: string;
  formName?: string;
  createdTime?: string;
}

/**
 * Plano B quando a chave do CRM não tem o grupo "ads" (a lista de formulários exige): monta a lista
 * pelos leads de formulário dos últimos 90 dias, que a chave já consegue ler. Só aparece formulário
 * que já recebeu lead; os leads contados são os desse período.
 */
async function formsFromLeads(): Promise<{ forms: FormItem[] } | Response> {
  const since = Math.floor((Date.now() - LEAD_DAYS * 86_400_000) / 1000);
  const byId = new Map<string, FormItem>();
  let cursor: string | null = null;
  for (let page = 0; page < LEAD_PAGES; page++) {
    const params = new URLSearchParams({ platform: 'meta', limit: String(LEAD_PAGE), since: String(since) });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`/v1/ads/leads?${params}`);
    if (!res.ok) return passthrough(res);
    const body = (await res.json()) as { leads?: ZernioLead[]; pagination?: { hasMore?: boolean; cursor?: string | null } };
    for (const l of body.leads ?? []) {
      if (!l.formId) continue;
      const cur = byId.get(l.formId) ?? {
        id: l.formId,
        name: l.formName || l.formId,
        status: '',
        leadsCount: 0,
        createdTime: null,
      };
      cur.leadsCount += 1;
      if (l.createdTime && (!cur.createdTime || l.createdTime > cur.createdTime)) cur.createdTime = l.createdTime;
      byId.set(l.formId, cur);
    }
    cursor = body.pagination?.cursor ?? null;
    if (!body.pagination?.hasMore || !cursor) break;
  }
  return { forms: [...byId.values()] };
}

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

  const forms: FormItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ accountId: settings.account_id as string, limit: String(PAGE) });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`/v1/ads/lead-forms?${params}`);
    if (res.status === 403 && page === 0) {
      const fallback = await formsFromLeads();
      if (fallback instanceof Response) return fallback;
      fallback.forms.sort((a, b) => (b.createdTime ?? '').localeCompare(a.createdTime ?? ''));
      return Response.json({ forms: fallback.forms, partial: true });
    }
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

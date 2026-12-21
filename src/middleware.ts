import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { forgetApproval, isRecentlyApproved, rememberApproved } from '@/lib/approval-cache';
import { supabaseEnv } from '@/lib/supabase/env';

// /api/webhooks: chamadas da Zernio, sem sessão; a rota confere a assinatura.
const PUBLIC_PREFIXES = ['/login', '/auth', '/api/webhooks'];

function isPublic(path: string): boolean {
  return PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

export async function middleware(request: NextRequest) {
  const env = supabaseEnv();
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith('/api/');

  if (!env) {
    const body = {
      error: 'Supabase não configurado: defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.',
      code: 'missing_supabase_env',
    };
    return isApi
      ? NextResponse.json(body, { status: 500 })
      : new NextResponse(body.error, { status: 500 });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  /** Redirect while keeping any refreshed session cookies. */
  const redirectTo = (pathname: string, search = '') => {
    const url = request.nextUrl.clone();
    url.pathname = pathname;
    url.search = search;
    const redirect = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  };

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (!userId) {
    if (isPublic(path)) return response;
    if (isApi) return NextResponse.json({ error: 'Não autenticado', code: 'unauthenticated' }, { status: 401 });
    const next = `${path}${request.nextUrl.search}`;
    return redirectTo('/login', next === '/' ? '' : `?next=${encodeURIComponent(next)}`);
  }

  // Aprovado conferido há poucos segundos: não consulta o banco de novo (veja approval-cache.ts).
  // Quem não está aprovado é sempre conferido no banco, para a aprovação nova valer na hora.
  let approved = isRecentlyApproved(userId);
  if (!approved) {
    const { data: member } = await supabase
      .from('team_members')
      .select('approved')
      .eq('user_id', userId)
      .maybeSingle();
    approved = member?.approved === true;
    if (approved) rememberApproved(userId);
    else forgetApproval(userId);
  }

  if (path.startsWith('/auth/')) return response;
  if (path === '/login') return approved ? redirectTo('/') : redirectTo('/pending');

  if (!approved) {
    if (isApi) {
      return NextResponse.json(
        { error: 'Seu acesso ainda não foi aprovado por um admin.', code: 'not_approved' },
        { status: 403 },
      );
    }
    return path === '/pending' ? response : redirectTo('/pending');
  }
  if (path === '/pending') return redirectTo('/');
  return response;
}

export const config = {
  // sw.js e o manifesto precisam abrir sem sessão: o navegador os busca sem cookies.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};

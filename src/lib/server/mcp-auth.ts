import type { AuthInfo } from '@modelcontextprotocol/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseEnv } from '@/lib/supabase/env';

/**
 * Login do servidor MCP. Quem emite o token é o Supabase Auth (servidor OAuth 2.1 do projeto):
 * a pessoa entra com a conta do CRM, aprova o acesso e o cliente (o Claude, por exemplo) passa a
 * mandar `Authorization: Bearer <token>`. Aqui o token é conferido e vira um cliente do Supabase
 * que age como essa pessoa, com as regras de acesso do banco (RLS) valendo.
 */

const NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

let verifier: SupabaseClient | null = null;

/** Cliente sem sessão, reaproveitado entre chamadas para guardar as chaves públicas (JWKS). */
function verifierClient(): SupabaseClient | null {
  const env = supabaseEnv();
  if (!env) return null;
  verifier ??= createClient(env.url, env.key, { auth: NO_SESSION });
  return verifier;
}

/** Endereço do emissor dos tokens (o Auth do projeto). */
export function authIssuer(): string | null {
  const env = supabaseEnv();
  return env ? `${env.url.replace(/\/+$/, '')}/auth/v1` : null;
}

/**
 * Confere o token (assinatura, validade, emissor e papel) e devolve quem é a pessoa.
 * Devolve `undefined` em qualquer dúvida: a rota responde 401 e o cliente refaz o login.
 */
export async function verifyMcpToken(_req: Request, bearerToken?: string): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;
  const client = verifierClient();
  const issuer = authIssuer();
  if (!client || !issuer) return undefined;

  const { data, error } = await client.auth.getClaims(bearerToken);
  if (error || !data?.claims) return undefined;
  const claims = data.claims as Record<string, unknown>;

  const sub = typeof claims.sub === 'string' ? claims.sub : '';
  if (!sub) return undefined;
  // Só token de pessoa logada: a chave pública (anon) e a de serviço não entram.
  if (claims.role !== 'authenticated') return undefined;
  if (typeof claims.iss !== 'string' || claims.iss.replace(/\/+$/, '') !== issuer) return undefined;
  const exp = typeof claims.exp === 'number' ? claims.exp : undefined;
  if (exp !== undefined && exp <= Date.now() / 1000) return undefined;

  return {
    token: bearerToken,
    clientId: typeof claims.client_id === 'string' && claims.client_id ? claims.client_id : 'zerncrm-sessao',
    scopes: typeof claims.scope === 'string' ? claims.scope.split(' ').filter(Boolean) : [],
    expiresAt: exp,
    extra: { userId: sub },
  };
}

/** Cliente do Supabase que consulta como a pessoa dona do token (RLS aplicada). */
export function clientForToken(token: string): SupabaseClient {
  const env = supabaseEnv();
  if (!env) throw new Error('Supabase não configurado.');
  return createClient(env.url, env.key, {
    auth: NO_SESSION,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Middleware de login e aprovação, com o Supabase trocado por dados fictícios.

const state = {
  userId: null as string | null,
  member: null as { approved: boolean } | null,
  memberQueries: 0,
};

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getClaims: async () => ({ data: state.userId ? { claims: { sub: state.userId } } : null }),
    },
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => {
          state.memberQueries += 1;
          return { data: state.member };
        },
      };
      return chain;
    },
  }),
}));

import { APPROVAL_TTL_MS, forgetApproval } from '@/lib/approval-cache';
import { middleware } from '@/middleware';

const OLD_ENV = { ...process.env };

function call(path: string, method = 'GET') {
  return middleware(new NextRequest(`https://crm.test${path}`, { method }));
}

function location(res: Response): string {
  return new URL(res.headers.get('location') ?? '', 'https://crm.test').pathname + new URL(res.headers.get('location') ?? '', 'https://crm.test').search;
}

beforeEach(() => {
  process.env = { ...OLD_ENV };
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fake';
  state.userId = null;
  state.member = null;
  state.memberQueries = 0;
  forgetApproval();
  vi.useRealTimers();
});

describe('middleware: sem sessão', () => {
  it('API responde 401 em JSON', async () => {
    const res = await call('/api/conversations');
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('unauthenticated');
  });

  it.each([
    '/api/accounts',
    '/api/settings',
    '/api/leads/sync',
    '/api/meta/sync',
    '/api/usage/sync',
    '/api/push/test',
    '/api/media',
    '/api/whatsapp/calls',
    '/api/conversations/abc/messages',
  ])('%s é barrada', async (path) => {
    expect((await call(path, 'POST')).status).toBe(401);
  });

  it('página manda para o login guardando o destino', async () => {
    const res = await call('/pipeline');
    expect(res.status).toBe(307);
    expect(location(res)).toBe('/login?next=%2Fpipeline');
  });

  it('a raiz vai para o login sem destino', async () => {
    expect(location(await call('/'))).toBe('/login');
  });

  it('login, auth e webhooks ficam abertos', async () => {
    for (const path of ['/login', '/auth/callback', '/api/webhooks/zernio']) {
      const res = await call(path, 'POST');
      expect(res.status, path).toBe(200);
    }
  });

  it('um endereço que só começa igual não vira público', async () => {
    expect((await call('/api/webhooks-falso')).status).toBe(401);
    expect((await call('/api/webhooksx/zernio')).status).toBe(401);
    expect((await call('/loginx')).status).toBe(307);
  });

  it('não consulta a equipe sem sessão', async () => {
    await call('/api/accounts');
    expect(state.memberQueries).toBe(0);
  });
});

describe('middleware: logado mas não aprovado', () => {
  beforeEach(() => {
    state.userId = 'u1';
  });

  it.each([null, { approved: false }])('API responde 403 (%o)', async (member) => {
    state.member = member;
    const res = await call('/api/conversations');
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('not_approved');
  });

  it('páginas vão para /pending, que fica aberta', async () => {
    state.member = { approved: false };
    expect(location(await call('/pipeline'))).toBe('/pending');
    expect((await call('/pending')).status).toBe(200);
  });

  it('o login leva para /pending', async () => {
    state.member = { approved: false };
    expect(location(await call('/login'))).toBe('/pending');
  });
});

describe('middleware: aprovado', () => {
  beforeEach(() => {
    state.userId = 'u1';
    state.member = { approved: true };
  });

  it('API e páginas passam', async () => {
    expect((await call('/api/conversations')).status).toBe(200);
    expect((await call('/pipeline')).status).toBe(200);
  });

  it('login e pending mandam para a raiz', async () => {
    expect(location(await call('/login'))).toBe('/');
    expect(location(await call('/pending'))).toBe('/');
  });

  it('o callback de auth passa', async () => {
    expect((await call('/auth/callback')).status).toBe(200);
  });

  it('só um valor exatamente true aprova', async () => {
    state.member = { approved: 'true' as unknown as boolean };
    expect((await call('/api/conversations')).status).toBe(403);
  });
});

describe('middleware: configuração', () => {
  it('sem as variáveis do Supabase responde 500 e não deixa passar', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    state.userId = 'u1';
    state.member = { approved: true };
    const api = await call('/api/conversations');
    expect(api.status).toBe(500);
    expect(((await api.json()) as { code: string }).code).toBe('missing_supabase_env');
    expect((await call('/pipeline')).status).toBe(500);
  });
});

describe('middleware: aprovação guardada por poucos segundos', () => {
  beforeEach(() => {
    state.userId = 'u1';
    state.member = { approved: true };
  });

  it('a primeira requisição consulta a equipe e as seguintes não', async () => {
    for (let i = 0; i < 5; i++) expect((await call('/api/conversations')).status).toBe(200);
    expect(state.memberQueries).toBe(1);
  });

  it('passado o prazo, consulta de novo e vê a revogação', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
    expect((await call('/api/conversations')).status).toBe(200);
    state.member = { approved: false };
    // Dentro do prazo ainda passa (as rotas e o banco conferem de novo).
    vi.setSystemTime(Date.now() + APPROVAL_TTL_MS - 1000);
    expect((await call('/api/conversations')).status).toBe(200);
    expect(state.memberQueries).toBe(1);
    // Depois do prazo, o banco manda: 403.
    vi.setSystemTime(Date.now() + 2000);
    expect((await call('/api/conversations')).status).toBe(403);
    expect(state.memberQueries).toBe(2);
  });

  it('quem não está aprovado é conferido toda vez, então a aprovação nova vale na hora', async () => {
    state.member = { approved: false };
    expect((await call('/api/conversations')).status).toBe(403);
    expect((await call('/api/conversations')).status).toBe(403);
    expect(state.memberQueries).toBe(2);
    state.member = { approved: true };
    expect((await call('/api/conversations')).status).toBe(200);
  });

  it('o prazo de uma pessoa não vale para outra', async () => {
    expect((await call('/api/conversations')).status).toBe(200);
    state.userId = 'u2';
    state.member = { approved: false };
    expect((await call('/api/conversations')).status).toBe(403);
    expect(state.memberQueries).toBe(2);
  });

  it('sem sessão, a aprovação guardada de alguém não abre nada', async () => {
    expect((await call('/api/conversations')).status).toBe(200);
    state.userId = null;
    expect((await call('/api/conversations')).status).toBe(401);
  });
});

describe('middleware: servidor MCP', () => {
  it('a rota do MCP e a descoberta OAuth passam sem cookie (a rota confere o token ela mesma)', async () => {
    for (const path of ['/api/mcp', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/api/mcp']) {
      expect((await call(path, 'POST')).status, path).toBe(200);
    }
    expect(state.memberQueries).toBe(0);
  });

  it('nada parecido passa junto', async () => {
    expect((await call('/api/mcpx')).status).toBe(401);
    expect((await call('/api/mcp/outra')).status).toBe(401);
    expect((await call('/api/mcp-admin')).status).toBe(401);
    expect((await call('/.well-known/outra-coisa')).status).toBe(307);
    expect((await call('/.well-known/oauth-protected-resourcex')).status).toBe(307);
  });

  it('a tela de consentimento exige login e guarda o pedido para depois', async () => {
    const res = await call('/oauth/consent?authorization_id=abc123');
    expect(res.status).toBe(307);
    expect(location(res)).toBe('/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc123');
  });

  it('quem não foi aprovado não chega à tela de consentimento', async () => {
    state.userId = 'u1';
    state.member = { approved: false };
    expect(location(await call('/oauth/consent?authorization_id=abc123'))).toBe('/pending');
  });

  it('aprovado abre a tela de consentimento', async () => {
    state.userId = 'u1';
    state.member = { approved: true };
    expect((await call('/oauth/consent?authorization_id=abc123')).status).toBe(200);
  });
});

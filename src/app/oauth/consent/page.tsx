'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MCP_NEVER } from '@/lib/mcp/catalog';
import { createClient } from '@/lib/supabase/client';

/**
 * Tela de consentimento do login OAuth (servidor OAuth 2.1 do Supabase Auth).
 * O Supabase manda a pessoa para cá com `?authorization_id=...` quando um aplicativo (o Claude,
 * por exemplo) pede para se conectar ao Zerncrm. Só chega aqui quem está logado e aprovado
 * (o middleware cuida disso e guarda o endereço para voltar depois do login).
 */

interface Details {
  clientName: string;
  clientUri: string | null;
  redirectHost: string | null;
  email: string;
  /** Chaves do painel agora (o administrador pode mudar depois). Nulo quando não deu para ler. */
  switches: { enabled: boolean; allow_write: boolean; allow_send: boolean } | null;
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** " Hoje: ligado/desligado." conforme as chaves do painel; vazio quando não deu para ler. */
function switchNote(switches: Details['switches'], key: 'allow_write' | 'allow_send'): string {
  if (!switches) return '';
  return switches.enabled && switches[key] ? ' Hoje: ligado.' : ' Hoje: desligado.';
}

function ConsentCard() {
  const authorizationId = useSearchParams().get('authorization_id') ?? '';
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);

  useEffect(() => {
    document.title = 'Autorizar acesso · Zerncrm';
    if (!authorizationId) {
      setError('Este endereço só funciona a partir de um pedido de conexão. Volte ao aplicativo e tente conectar de novo.');
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error: err } = await createClient().auth.oauth.getAuthorizationDetails(authorizationId);
      if (cancelled) return;
      if (err || !data) {
        setError('Este pedido de conexão expirou ou não é válido. Volte ao aplicativo e tente conectar de novo.');
        return;
      }
      // Já autorizado antes: o Supabase devolve direto o endereço de volta.
      if (!('authorization_id' in data)) {
        window.location.assign(data.redirect_url);
        return;
      }
      // Mostra o estado atual das chaves do assistente. Se não der para ler, o texto fica genérico.
      const { data: row } = await createClient().from('mcp_settings').select('enabled, allow_write, allow_send').maybeSingle();
      if (cancelled) return;
      setDetails({
        switches: row
          ? { enabled: row.enabled === true, allow_write: row.allow_write === true, allow_send: row.allow_send === true }
          : null,
        clientName: data.client.name || 'Aplicativo sem nome',
        clientUri: data.client.uri || null,
        redirectHost: hostOf(data.redirect_uri),
        email: data.user.email,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [authorizationId]);

  async function decide(choice: 'approve' | 'deny') {
    setBusy(choice);
    setError(null);
    const oauth = createClient().auth.oauth;
    const { data, error: err } =
      choice === 'approve'
        ? await oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
        : await oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (err || !data?.redirect_url) {
      setBusy(null);
      setError('Não foi possível concluir. Volte ao aplicativo e tente conectar de novo.');
      return;
    }
    window.location.assign(data.redirect_url);
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-[var(--chat-canvas)] p-6">
      <div className="w-full max-w-md space-y-5 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-8 shadow-sm">
        <div className="text-center">
          <ShieldCheck className="mx-auto size-8 text-primary" aria-hidden />
          <h1 className="mt-3 text-lg font-semibold tracking-tight">Autorizar acesso ao Zerncrm</h1>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {!details && !error && <p className="text-center text-sm text-muted-foreground">Carregando…</p>}

        {details && (
          <>
            <p className="text-sm">
              <strong translate="no">{details.clientName}</strong> quer se conectar ao Zerncrm com a sua conta{' '}
              <strong translate="no">{details.email}</strong>.
            </p>

            <dl className="space-y-1 rounded-lg border border-[var(--chat-border)] p-3 text-sm">
              {details.clientUri && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Site do aplicativo</dt>
                  <dd className="truncate font-medium" translate="no">
                    {hostOf(details.clientUri) ?? details.clientUri}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Depois você volta para</dt>
                <dd className="truncate font-medium" translate="no">
                  {details.redirectHost ?? 'endereço desconhecido'}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 text-sm">
              <p className="font-medium">Com o seu login, o aplicativo vai poder:</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Ler os leads, o pipeline, as metas, os resultados, os fluxos e os modelos que você já vê no CRM.</li>
                <li>
                  Mover e etiquetar leads, organizar pipelines, etapas e etiquetas e montar fluxos e modelos em rascunho, até onde
                  o seu acesso permite.{switchNote(details.switches, 'allow_write')}
                </li>
                <li>
                  Enviar mensagens aos leads, publicar fluxos e mandar modelos para a Meta, se o administrador deixar ligado.
                  {switchNote(details.switches, 'allow_send')}
                </li>
              </ul>
              <p className="font-medium">Não vai poder:</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>{MCP_NEVER}</li>
              </ul>
              <p className="text-xs text-muted-foreground">
                O administrador liga e desliga essas permissões em Integrações, e a mudança vale também para aplicativos já
                conectados.
              </p>
            </div>

            <p className="text-xs text-muted-foreground">
              Só permita se foi você quem pediu esta conexão agora. Se não reconhece o aplicativo ou o endereço acima, recuse.
            </p>

            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" disabled={busy !== null} onClick={() => void decide('deny')}>
                {busy === 'deny' ? 'Recusando…' : 'Recusar'}
              </Button>
              <Button type="button" className="flex-1" disabled={busy !== null} onClick={() => void decide('approve')}>
                {busy === 'approve' ? 'Permitindo…' : 'Permitir'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function OAuthConsentPage() {
  return (
    <Suspense>
      <ConsentCard />
    </Suspense>
  );
}

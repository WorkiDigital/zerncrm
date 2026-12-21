'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EagleBackdrop } from '@/components/thread/eagle-backdrop';
import { safeNext } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/client';
import { useLoginBrand } from '@/hooks/useBrand';
import { DEFAULT_LOGIN_BRAND } from '@/lib/brand';

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (m.includes('already registered')) return 'Este e-mail já tem cadastro. Entre com a senha.';
  if (m.includes('password should be at least')) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (m.includes('rate limit')) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  return message;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const brand = useLoginBrand();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get('error') ? 'Não foi possível confirmar o e-mail. Tente entrar de novo.' : null,
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) throw err;
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full bg-[var(--chat-canvas)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* Só no computador (a partir de 1024 px): a águia em vídeo, que olha para o formulário. */}
      <div className="relative hidden lg:block">
        <EagleBackdrop fit="cover" minWidth={1024} />
      </div>
      <div className="flex items-center justify-center p-6 lg:border-l lg:border-[var(--chat-border)]">
        <form
          onSubmit={onSubmit}
          className="w-full max-w-sm space-y-4 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-8 shadow-sm"
        >
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/aguia-marca.png"
              alt=""
              width={64}
              height={64}
              className="mx-auto size-16"
            />
            {/* Fica invisível até o texto salvo chegar, para o padrão não piscar antes do texto escolhido. */}
            <div className={brand ? undefined : 'invisible'}>
              <h1 className="mt-3 text-lg font-semibold tracking-tight">{(brand ?? DEFAULT_LOGIN_BRAND).title}</h1>
              {(brand ?? DEFAULT_LOGIN_BRAND).subtitle ? (
                <p className="mt-1 text-sm text-muted-foreground">{(brand ?? DEFAULT_LOGIN_BRAND).subtitle}</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Senha</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Aguarde…' : 'Entrar'}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Sem acesso? Peça para o administrador criar o seu.
          </p>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MailCheck } from 'lucide-react';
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
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get('error') ? 'Não foi possível confirmar o e-mail. Tente entrar de novo.' : null,
  );
  const [signupDone, setSignupDone] = useState(false);

  function switchMode(m: 'signin' | 'signup') {
    setMode(m);
    setError(null);
    setSignupDone(false);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      if (mode === 'signup') {
        const { error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
        });
        if (err) throw err;
        setSignupDone(true);
        return;
      }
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
        {signupDone ? (
          <div className="w-full max-w-sm space-y-5 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-8 text-center shadow-sm">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-500/10">
              <MailCheck className="size-8 text-emerald-600" strokeWidth={1.75} />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight">Confirme seu e-mail</h1>
              <p className="text-sm text-muted-foreground">
                Enviamos um link de confirmação para{' '}
                <span className="font-medium text-foreground">{email}</span>. Abra o e-mail e clique no link para
                ativar a conta.
              </p>
            </div>
            <p className="text-xs text-muted-foreground">Não encontrou? Olhe também a caixa de spam ou lixo eletrônico.</p>
            <Button type="button" variant="outline" className="w-full" onClick={() => switchMode('signin')}>
              Voltar para entrar
            </Button>
          </div>
        ) : (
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
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={mode === 'signup' ? 6 : undefined}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Aguarde…' : mode === 'signup' ? 'Criar conta' : 'Entrar'}
            </Button>

            {mode === 'signin' ? (
              <p className="text-center text-xs text-muted-foreground">
                Não tem conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  Criar conta
                </button>
              </p>
            ) : (
              <p className="text-center text-xs text-muted-foreground">
                Já tem conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  Entrar
                </button>
              </p>
            )}
          </form>
        )}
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

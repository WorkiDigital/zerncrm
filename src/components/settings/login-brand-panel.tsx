'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useLoginBrandSettings, useSaveLoginBrand } from '@/hooks/useBrand';
import { useMe } from '@/hooks/useCrm';
import {
  DEFAULT_LOGIN_BRAND,
  LOGIN_SUBTITLE_MAX,
  LOGIN_TITLE_MAX,
  brandPatch,
  type LoginBrand,
} from '@/lib/brand';

/** Integrações (só administrador): título e frase que aparecem na tela de entrada. */
export function LoginBrandPanel() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const current = useLoginBrandSettings(isAdmin);
  const save = useSaveLoginBrand();
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');

  const saved = current.data;
  useEffect(() => {
    if (!saved) return;
    setTitle(saved.title);
    setSubtitle(saved.subtitle);
  }, [saved]);

  if (!isAdmin) return null;

  const patch = brandPatch({ title, subtitle });
  const dirty = !!saved && (title !== saved.title || subtitle !== saved.subtitle);

  const run = (value: LoginBrand, ok: string) =>
    save.mutate(value, {
      onSuccess: () => toast.success(ok),
      onError: (err) => toast.error(err instanceof Error ? err.message : 'Não foi possível salvar'),
    });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!patch) return;
    run({ title, subtitle }, 'Texto da tela de entrada salvo');
  };

  return (
    <section className="mt-3" id="tela-de-entrada">
      <h2 className="text-sm font-semibold">Tela de entrada</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        O título e a frase embaixo dele, na tela de login. Quem abre o endereço do CRM vê isto antes de entrar.
      </p>
      {current.isLoading ? (
        <Skeleton className="mt-3 h-44 w-full rounded-xl" />
      ) : current.isError ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Não foi possível ler o texto atual. Atualize a página para tentar de novo.
        </p>
      ) : (
        <form
          onSubmit={onSubmit}
          className="mt-3 space-y-4 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4"
        >
          <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="login-title">Título</Label>
              <span className="text-xs text-muted-foreground" aria-hidden>
                {title.length}/{LOGIN_TITLE_MAX}
              </span>
            </div>
            <Input
              id="login-title"
              value={title}
              maxLength={LOGIN_TITLE_MAX}
              autoComplete="off"
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="login-subtitle">Frase embaixo do título</Label>
              <span className="text-xs text-muted-foreground" aria-hidden>
                {subtitle.length}/{LOGIN_SUBTITLE_MAX}
              </span>
            </div>
            <Input
              id="login-subtitle"
              value={subtitle}
              maxLength={LOGIN_SUBTITLE_MAX}
              autoComplete="off"
              onChange={(e) => setSubtitle(e.target.value)}
              aria-describedby="login-subtitle-help"
            />
            <p id="login-subtitle-help" className="text-xs text-muted-foreground">
              Pode deixar em branco para não mostrar frase nenhuma.
            </p>
          </div>

          </div><div className="flex flex-col items-center rounded-xl border border-[var(--chat-border)] bg-[var(--chat-canvas)] px-4 py-6 text-center" aria-label="Prévia">
            <span className="self-start text-xs text-muted-foreground">Prévia de entrada</span>
            <Image src="/aguia-marca.png" width={80} height={65} className="my-3 h-16 w-auto object-contain" alt="Águia da marca" />
            <p className="text-base font-semibold tracking-tight">{patch?.login_title ?? DEFAULT_LOGIN_BRAND.title}</p>
            {patch?.login_subtitle ? (
              <p className="mt-1 text-sm text-muted-foreground">{patch.login_subtitle}</p>
            ) : null}
            <div className="mt-5 w-full max-w-60 space-y-2 text-left text-xs text-muted-foreground" aria-hidden><div className="rounded-md border bg-background p-2">Seu e-mail</div><div className="rounded-md border bg-background p-2">Sua senha</div><div className="rounded-md bg-[var(--inbox-action-bg)] p-2 text-center text-[var(--inbox-action-fg)]">Entrar</div></div>
          </div></div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={
                save.isPending ||
                (saved?.title === DEFAULT_LOGIN_BRAND.title && saved?.subtitle === DEFAULT_LOGIN_BRAND.subtitle)
              }
              onClick={() => run(DEFAULT_LOGIN_BRAND, 'Texto padrão restaurado')}
            >
              Restaurar o texto padrão
            </Button>
            <Button type="submit" disabled={!dirty || !patch || save.isPending}>
              {save.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

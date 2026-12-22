'use client';

import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { useMe } from '@/hooks/useCrm';
import { useMetaActions, useMetaForms, useMetaSettings } from '@/hooks/useMeta';
import { cn, plural } from '@/lib/utils';

/**
 * Integrações: quais formulários da Meta viram card no pipeline.
 * Nulo = todos (inclusive os novos). Com lista, só os marcados; quem já virou card continua lá.
 */
export function FormsPanel() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const settings = useMetaSettings();
  const s = settings.data;
  const forms = useMetaForms(!!s);
  const { saveSettings } = useMetaActions();

  const run = (p: Promise<unknown>) =>
    p.then(
      () => toast.success('Salvo'),
      (err) => toast.error(err instanceof Error ? err.message : 'Não foi possível salvar'),
    );

  if (settings.isLoading || !s) {
    return (
      <section className="mt-8">
        <h2 className="text-sm font-semibold">Formulários da Meta</h2>
        <Skeleton className="mt-3 h-32 w-full rounded-xl" />
      </section>
    );
  }

  const chosen = s.import_form_ids ?? null;
  const all = chosen === null;
  const list = forms.data ?? [];
  const disabled = !isAdmin || saveSettings.isPending;

  const toggle = (id: string, on: boolean) => {
    const base = chosen ?? [];
    const next = on ? [...new Set([...base, id])] : base.filter((x) => x !== id);
    void run(saveSettings.mutateAsync({ import_form_ids: next }));
  };

  return (
    <section className="mt-3" id="formularios">
      <h2 className="text-sm font-semibold">Formulários da Meta</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Escolha de quais formulários o lead vira card em “Novo lead”, mesmo sem ter escrito no WhatsApp.
      </p>

      <div className="mt-3 space-y-3 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4">
        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="forms-mode"
              className="mt-0.5 size-4 accent-primary"
              checked={all}
              disabled={disabled}
              onChange={() => void run(saveSettings.mutateAsync({ import_form_ids: null }))}
            />
            <span>
              Todos os formulários
              <span className="block text-xs text-muted-foreground">Os formulários novos entram sozinhos.</span>
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="forms-mode"
              className="mt-0.5 size-4 accent-primary"
              checked={!all}
              disabled={disabled || forms.isLoading}
              onChange={() => void run(saveSettings.mutateAsync({ import_form_ids: list.map((f) => f.id) }))}
            />
            <span>
              Só os que eu marcar
              <span className="block text-xs text-muted-foreground">Formulário novo só entra depois que você marcar.</span>
            </span>
          </label>
        </div>

        {forms.isLoading && <Skeleton className="h-20 w-full rounded-lg" />}
        {forms.isError && (
          <p className="text-xs text-red-700 dark:text-red-400">
            Não consegui ler a lista de formulários na Zernio. {forms.error instanceof Error ? forms.error.message : ''}
          </p>
        )}
        {forms.data && list.length === 0 && (
          <p className="text-xs text-muted-foreground">Nenhum formulário encontrado na página ligada à Zernio.</p>
        )}

        {list.length > 0 && (
          <ul className="divide-y divide-[var(--chat-border)] rounded-lg border border-[var(--chat-border)]">
            {list.map((f) => {
              const on = all || (chosen ?? []).includes(f.id);
              return (
                <li key={f.id}>
                  <label className={cn('flex items-center gap-3 px-3 py-2 text-sm', all && 'opacity-60')}>
                    <input
                      type="checkbox"
                      className="size-4 flex-none accent-primary"
                      checked={on}
                      disabled={disabled || all}
                      onChange={(e) => toggle(f.id, e.target.checked)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{f.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {plural(f.leadsCount, 'lead', 'leads')}{f.status && f.status !== 'ACTIVE' ? ` · ${f.status.toLowerCase()}` : ''}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          Quem já virou card continua no pipeline. A escolha vale para os próximos formulários. Só o administrador muda.
        </p>
      </div>
    </section>
  );
}

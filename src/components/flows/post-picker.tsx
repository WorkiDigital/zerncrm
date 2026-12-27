'use client';

import { useState } from 'react';
import { Check, ImageOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useInstagramPosts } from '@/hooks/useFlows';
import type { FlowPost } from '@/lib/flows/types';
import { cn } from '@/lib/utils';

const day = (at: string) => (at ? new Date(at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }) : '');

/** Foto do post. O endereço do Instagram vence com o tempo: sem foto, fica o ícone. */
function Thumb({ src }: { src?: string }) {
  const [broken, setBroken] = useState(false);
  return src && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element -- vem do Instagram, sem otimizador
    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-full object-cover" />
  ) : (
    <ImageOff className="m-auto size-5 text-muted-foreground" aria-hidden />
  );
}

/** Marca em quais publicações o comentário começa o fluxo. */
export function PostPicker({ accountId, value, onChange }: { accountId: string; value: FlowPost[]; onChange: (posts: FlowPost[]) => void }) {
  const list = useInstagramPosts(accountId);
  const loaded = list.data?.pages.flatMap((p) => p.posts) ?? [];
  const picked = new Set(value.map((p) => p.id));
  // Marcado há tempo e ainda fora da página carregada: aparece no fim, para dar para desmarcar.
  const older = list.isSuccess ? value.filter((p) => !loaded.some((x) => x.id === p.id)).map((p) => ({ caption: '', url: '', ...p, image: '', at: '' })) : [];
  const toggle = (p: { id: string; caption?: string; url?: string }) =>
    onChange(picked.has(p.id) ? value.filter((x) => x.id !== p.id) : [...value, { id: p.id, caption: p.caption, url: p.url }]);

  if (list.isError) {
    return (
      <div className="space-y-2">
        <p className="text-[13px] text-muted-foreground">Não foi possível carregar os posts agora. {value.length > 0 && 'O que já estava marcado continua valendo.'}</p>
        <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => void list.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {value.length === 0 ? 'Marque pelo menos um post.' : value.length === 1 ? '1 post marcado' : `${value.length} posts marcados`}
      </p>
      <div role="group" aria-label="Posts" className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto overscroll-contain p-0.5">
        {list.isPending && Array.from({ length: 6 }, (_x, i) => <Skeleton key={i} className="aspect-square rounded-md" />)}
        {[...loaded, ...older].map((p) => {
          const on = picked.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              aria-label={`Post${p.at ? ` de ${day(p.at)}` : ''}: ${p.caption || 'sem legenda'}`}
              title={p.caption}
              onClick={() => toggle(p)}
              className={cn('relative flex aspect-square overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', on ? 'border-primary ring-2 ring-primary' : 'border-[var(--chat-border)]')}
            >
              <Thumb src={p.image} />
              {p.at && <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-xs text-white">{day(p.at)}</span>}
              {on && (
                <span className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-4" aria-hidden />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {list.isSuccess && !loaded.length && <p className="text-[13px] text-muted-foreground">Esta conta não tem posts.</p>}
      {list.hasNextPage && (
        <Button type="button" variant="outline" size="sm" className="h-10" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? 'Carregando…' : 'Ver posts mais antigos'}
        </Button>
      )}
    </div>
  );
}

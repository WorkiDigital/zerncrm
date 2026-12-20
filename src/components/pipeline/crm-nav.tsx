'use client';

import Link from 'next/link';
import { BarChart3, Inbox, KanbanSquare, LogOut, SlidersHorizontal, Users } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useMe } from '@/hooks/useCrm';
import { cn } from '@/lib/utils';

type Page = 'inbox' | 'pipeline' | 'results' | 'funnel' | 'team';

export function CrmNav({ active, children }: { active: Page; children?: React.ReactNode }) {
  const { data: me } = useMe();
  const link = (page: Page) =>
    cn(
      'gap-1.5 text-muted-foreground',
      active === page && 'bg-accent text-accent-foreground',
    );

  return (
    <header className="flex h-14 flex-none items-center gap-1 border-b border-[var(--chat-border)] bg-[var(--chat-surface)] px-4">
      <span className="mr-2 text-base font-semibold tracking-tight">Zerncrm</span>
      <Button variant="ghost" size="sm" asChild className={link('inbox')}>
        <Link href="/">
          <Inbox /> Conversas
        </Link>
      </Button>
      <Button variant="ghost" size="sm" asChild className={link('pipeline')}>
        <Link href="/pipeline">
          <KanbanSquare /> Pipeline
        </Link>
      </Button>
      <Button variant="ghost" size="sm" asChild className={link('results')}>
        <Link href="/resultados">
          <BarChart3 /> Resultados
        </Link>
      </Button>
      {me?.role === 'admin' && (
        <Button variant="ghost" size="sm" asChild className={link('funnel')}>
          <Link href="/settings/funil">
            <SlidersHorizontal /> Funil
          </Link>
        </Button>
      )}
      {me?.role === 'admin' && (
        <Button variant="ghost" size="sm" asChild className={link('team')}>
          <Link href="/team">
            <Users /> Equipe
          </Link>
        </Button>
      )}
      <div className="ml-auto flex items-center gap-1">
        {children}
        <ThemeToggle />
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="ghost" size="icon" aria-label="Sair">
            <LogOut className="size-4" />
          </Button>
        </form>
      </div>
    </header>
  );
}

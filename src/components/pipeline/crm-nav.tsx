'use client';

import Link from 'next/link';
import { BarChart3, Inbox, KanbanSquare, SlidersHorizontal, Users } from 'lucide-react';
import { AppMenu } from '@/components/app-menu';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { useMe } from '@/hooks/useCrm';
import { cn } from '@/lib/utils';

type Page = 'inbox' | 'pipeline' | 'results' | 'funnel' | 'team';

const TITLES: Record<Page, string> = {
  inbox: 'Conversas',
  pipeline: 'Pipeline',
  results: 'Resultados',
  funnel: 'Configurar funil',
  team: 'Equipe',
};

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
      <span className="text-sm text-muted-foreground md:hidden">{TITLES[active]}</span>
      <Button variant="ghost" size="sm" asChild className={cn(link('inbox'), 'hidden md:inline-flex')}>
        <Link href="/">
          <Inbox /> Conversas
        </Link>
      </Button>
      <Button variant="ghost" size="sm" asChild className={cn(link('pipeline'), 'hidden md:inline-flex')}>
        <Link href="/pipeline">
          <KanbanSquare /> Pipeline
        </Link>
      </Button>
      <Button variant="ghost" size="sm" asChild className={cn(link('results'), 'hidden md:inline-flex')}>
        <Link href="/resultados">
          <BarChart3 /> Resultados
        </Link>
      </Button>
      {me?.role === 'admin' && (
        <Button variant="ghost" size="sm" asChild className={cn(link('funnel'), 'hidden md:inline-flex')}>
          <Link href="/settings/funil">
            <SlidersHorizontal /> Funil
          </Link>
        </Button>
      )}
      {me?.role === 'admin' && (
        <Button variant="ghost" size="sm" asChild className={cn(link('team'), 'hidden md:inline-flex')}>
          <Link href="/team">
            <Users /> Equipe
          </Link>
        </Button>
      )}
      <div className="ml-auto flex items-center gap-1">
        {children}
        <ThemeToggle />
        <AppMenu />
      </div>
    </header>
  );
}

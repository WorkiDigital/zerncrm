'use client';

import Link from 'next/link';
import {
  BarChart3,
  Inbox,
  KanbanSquare,
  LogOut,
  Menu,
  Plug,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UsageDot, UsageMeterRow } from '@/components/usage/usage-meter';
import { useMe } from '@/hooks/useCrm';
import { canViewResults } from '@/lib/crm-access';

/** One menu with every area of the CRM, so the headers stay clean on small screens. */
export function AppMenu() {
  const { data: me } = useMe();
  const admin = me?.role === 'admin';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Menu" className="relative">
          <Menu className="size-4" />
          <UsageDot />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Atendimento</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href="/">
            <Inbox /> Conversas
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/pipeline">
            <KanbanSquare /> Pipeline
          </Link>
        </DropdownMenuItem>
        {(!me || canViewResults(me)) && (
          <DropdownMenuItem asChild>
            <Link href="/resultados">
              <BarChart3 /> Resultados
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-muted-foreground">Configurações</DropdownMenuLabel>
        {admin && (
          <DropdownMenuItem asChild>
            <Link href="/settings/funil">
              <SlidersHorizontal /> Configurar funil
            </Link>
          </DropdownMenuItem>
        )}
        {admin && (
          <DropdownMenuItem asChild>
            <Link href="/team">
              <Users /> Equipe
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Plug /> Integrações
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/resultados#consumo" className="flex-col items-stretch py-2">
            <UsageMeterRow />
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <form action="/auth/signout" method="post" className="w-full">
            <button type="submit" className="flex w-full items-center gap-2">
              <LogOut /> Sair
            </button>
          </form>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

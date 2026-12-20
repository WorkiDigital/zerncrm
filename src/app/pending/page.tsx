import Link from 'next/link';
import { Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function PendingPage() {
  return (
    <div className="flex min-h-full items-center justify-center bg-[var(--chat-canvas)] p-6">
      <div className="w-full max-w-md rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-8 text-center shadow-sm">
        <Clock className="mx-auto size-8 text-muted-foreground/60" />
        <h1 className="mt-4 text-lg font-semibold tracking-tight">Acesso aguardando aprovação</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Seu cadastro foi criado. Peça para um admin aprovar seu acesso na página Equipe e depois
          toque em Verificar de novo.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild variant="outline">
            <Link href="/">Verificar de novo</Link>
          </Button>
          <form action="/auth/signout" method="post">
            <Button type="submit" variant="ghost">
              Sair
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

'use client';

import { redirect } from 'next/navigation';
import { CrmNav } from '@/components/pipeline/crm-nav';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useMe, useTeam, useUpdateMember } from '@/hooks/useCrm';
import { formatDateTimePt } from '@/lib/crm-format';

export default function TeamPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const team = useTeam();
  const update = useUpdateMember();

  if (!meLoading && me?.role !== 'admin') redirect('/pipeline');

  const members = team.data ?? [];
  const pending = members.filter((m) => !m.approved);
  const approved = members.filter((m) => m.approved);

  return (
    <div className="flex h-dvh flex-col bg-[var(--chat-canvas)] text-foreground">
      <CrmNav active="team" />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 overflow-y-auto p-6">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Equipe</h1>
          <p className="text-sm text-muted-foreground">
            Quem se cadastra fica pendente até você aprovar. Só pessoas aprovadas veem leads e conversas.
          </p>
        </div>

        {team.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Aguardando aprovação ({pending.length})</h2>
              {pending.length === 0 && (
                <p className="text-sm text-muted-foreground">Ninguém aguardando.</p>
              )}
              {pending.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center gap-3 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Cadastro em {formatDateTimePt(m.created_at)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    disabled={update.isPending}
                    onClick={() => update.mutate({ userId: m.user_id, patch: { approved: true } })}
                  >
                    Aprovar
                  </Button>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Com acesso ({approved.length})</h2>
              {approved.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center gap-3 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.email}</p>
                  </div>
                  <Badge variant={m.role === 'admin' ? 'default' : 'secondary'}>
                    {m.role === 'admin' ? 'Admin' : 'Membro'}
                  </Badge>
                  {m.user_id !== me?.user_id && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate({
                            userId: m.user_id,
                            patch: { role: m.role === 'admin' ? 'member' : 'admin' },
                          })
                        }
                      >
                        {m.role === 'admin' ? 'Tirar admin' : 'Tornar admin'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ userId: m.user_id, patch: { approved: false } })}
                      >
                        Revogar
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

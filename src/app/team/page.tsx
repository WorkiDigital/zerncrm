'use client';

import { useState } from 'react';
import { redirect } from 'next/navigation';
import { MobileTabBar } from '@/components/mobile-tab-bar';
import { CrmNav } from '@/components/pipeline/crm-nav';
import { InviteForm } from '@/components/team/invite-form';
import { MemberEditor } from '@/components/team/member-editor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDeleteInvite, useInvites, useMe, useTeam, useUpdateMember } from '@/hooks/useCrm';
import { memberName, restrictionSummary } from '@/lib/crm-access';
import { formatDateTimePt } from '@/lib/crm-format';

export default function TeamPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const team = useTeam();
  const update = useUpdateMember();
  const invites = useInvites();
  const deleteInvite = useDeleteInvite();
  const [editing, setEditing] = useState<string | null>(null);

  if (!meLoading && me?.role !== 'admin') redirect('/pipeline');

  const members = team.data ?? [];
  const pending = members.filter((m) => !m.approved);
  const approved = members.filter((m) => m.approved);

  return (
    <div className="flex h-full flex-col bg-[var(--chat-canvas)] text-foreground">
      <CrmNav active="team" />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 overflow-y-auto p-6">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Equipe</h1>
          <p className="text-sm text-muted-foreground">
            Convide pela lista abaixo e escolha o que cada pessoa pode fazer. Quem se cadastra sem convite fica
            pendente até você aprovar. Só pessoas aprovadas veem leads e conversas.
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Convidar pessoa</h2>
          <InviteForm />
          {(invites.data ?? []).length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Convites aguardando cadastro ({invites.data?.length})
              </h3>
              {(invites.data ?? []).map((inv) => (
                <div
                  key={inv.email}
                  className="flex items-center gap-3 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{inv.full_name || inv.email}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {inv.full_name ? `${inv.email} · ` : ''}
                      {inv.job_title ? `${inv.job_title} · ` : ''}
                      {inv.role === 'admin' ? 'Administrador' : 'Membro'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={deleteInvite.isPending}
                    onClick={() => deleteInvite.mutate(inv.email)}
                  >
                    Cancelar convite
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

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
              {approved.map((m) => {
                const limits = restrictionSummary(m);
                return (
                  <div
                    key={m.user_id}
                    className="rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{memberName(m)}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {m.email}
                          {m.job_title ? ` · ${m.job_title}` : ''}
                        </p>
                        {limits.length > 0 && (
                          <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">{limits.join(' · ')}</p>
                        )}
                      </div>
                      <Badge variant={m.role === 'admin' ? 'default' : 'secondary'}>
                        {m.role === 'admin' ? 'Admin' : 'Membro'}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(editing === m.user_id ? null : m.user_id)}
                      >
                        Editar
                      </Button>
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
                    {editing === m.user_id && <MemberEditor member={m} onDone={() => setEditing(null)} />}
                  </div>
                );
              })}
            </section>
          </>
        )}
      </main>
      <MobileTabBar />
    </div>
  );
}

'use client';

import { useState } from 'react';
import { PermissionFields } from '@/components/team/permission-fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { useSetMemberPassword, useUpdateMember } from '@/hooks/useCrm';
import type { PermissionKey, PermissionSet } from '@/lib/crm-access';
import type { TeamMember } from '@/lib/crm-types';

/** Edita nome, função e permissões de quem já está na equipe. */
export function MemberEditor({ member, onDone }: { member: TeamMember; onDone: () => void }) {
  const update = useUpdateMember();
  const setPass = useSetMemberPassword();
  const [newPassword, setNewPassword] = useState('');
  const [name, setName] = useState(member.full_name ?? '');
  const [title, setTitle] = useState(member.job_title ?? '');
  const [perms, setPerms] = useState<PermissionSet>({
    only_own_leads: member.only_own_leads,
    can_send_messages: member.can_send_messages,
    can_move_leads: member.can_move_leads,
    can_view_results: member.can_view_results,
    can_see_whatsapp: member.can_see_whatsapp,
    can_see_instagram: member.can_see_instagram,
  });
  const admin = member.role === 'admin';

  function save() {
    update.mutate(
      {
        userId: member.user_id,
        patch: { full_name: name.trim() || null, job_title: title.trim() || null, ...perms },
      },
      { onSuccess: onDone },
    );
  }

  function changePassword() {
    setPass.mutate(
      { userId: member.user_id, password: newPassword },
      {
        onSuccess: () => {
          setNewPassword('');
          toast.success('Senha trocada. Passe a nova senha para a pessoa.');
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : 'Não foi possível trocar a senha'),
      },
    );
  }

  return (
    <div className="mt-3 space-y-3 border-t border-[var(--chat-border)] pt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Nome</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Função no time</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
        </label>
      </div>
      {admin ? (
        <p className="text-xs text-muted-foreground">Administrador tem acesso total, sem restrições.</p>
      ) : (
        <PermissionFields value={perms} onChange={(k: PermissionKey, on) => setPerms({ ...perms, [k]: on })} />
      )}
      <div className="flex items-end gap-2">
        <label className="block flex-1 space-y-1.5 text-sm">
          <span className="text-muted-foreground">Nova senha (mínimo 8 caracteres)</span>
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <Button size="sm" variant="outline" disabled={newPassword.length < 8 || setPass.isPending} onClick={changePassword}>
          Trocar senha
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button size="sm" disabled={update.isPending} onClick={save}>
          Salvar
        </Button>
      </div>
    </div>
  );
}

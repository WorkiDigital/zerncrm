'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { PermissionFields } from '@/components/team/permission-fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useInviteMember } from '@/hooks/useCrm';
import { DEFAULT_PERMISSIONS, type PermissionKey, type PermissionSet } from '@/lib/crm-access';

/** Admin cadastra a pessoa: nome, e-mail, função e o que ela pode fazer. */
export function InviteForm() {
  const invite = useInviteMember();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [perms, setPerms] = useState<PermissionSet>(DEFAULT_PERMISSIONS);

  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    try {
      const result = await invite.mutateAsync({
        email: email.trim(),
        full_name: name.trim(),
        job_title: title.trim(),
        role,
        ...perms,
      });
      toast.success(
        result === 'applied'
          ? 'Pessoa já tinha conta e foi liberada agora'
          : 'Convite criado. Peça para a pessoa criar a conta com esse e-mail.',
      );
      setName('');
      setEmail('');
      setTitle('');
      setRole('member');
      setPerms(DEFAULT_PERMISSIONS);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível convidar');
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Nome</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Maria Souza" maxLength={80} />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">E-mail</span>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="maria@empresa.com"
            required
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Função no time</span>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Atendente, Comercial, Gestor…"
            maxLength={60}
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-muted-foreground">Acesso</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'admin' | 'member')}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="member">Membro (segue as permissões abaixo)</option>
            <option value="admin">Administrador (acesso total)</option>
          </select>
        </label>
      </div>

      {role === 'member' && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Permissões</p>
          <PermissionFields value={perms} onChange={(k: PermissionKey, on) => setPerms({ ...perms, [k]: on })} />
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          A pessoa cria a própria senha ao se cadastrar com esse e-mail e confirma o e-mail. Só então entra, já com
          essas permissões.
        </p>
        <Button type="submit" size="sm" disabled={!valid || invite.isPending}>
          {invite.isPending ? 'Salvando…' : 'Convidar'}
        </Button>
      </div>
    </form>
  );
}

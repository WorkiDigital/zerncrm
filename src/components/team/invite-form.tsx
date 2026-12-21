'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { PermissionFields } from '@/components/team/permission-fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCreateMember } from '@/hooks/useCrm';
import { DEFAULT_PERMISSIONS, type PermissionKey, type PermissionSet } from '@/lib/crm-access';

/** Admin cria o acesso da pessoa: nome, e-mail, senha, função e o que ela pode fazer. */
export function InviteForm() {
  const create = useCreateMember();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [perms, setPerms] = useState<PermissionSet>(DEFAULT_PERMISSIONS);

  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    try {
      await create.mutateAsync({
        email: email.trim(),
        password,
        full_name: name.trim(),
        job_title: title.trim(),
        role,
        ...perms,
      });
      toast.success('Acesso criado. Passe o e-mail e a senha para a pessoa entrar.');
      setName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
      setTitle('');
      setRole('member');
      setPerms(DEFAULT_PERMISSIONS);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível criar o acesso');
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
          <span className="text-muted-foreground">Senha (mínimo 8 caracteres)</span>
          <div className="flex gap-2">
            <Input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setShowPassword((v) => !v)}>
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </Button>
          </div>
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
          A conta já nasce pronta, sem e-mail de confirmação. Passe o e-mail e a senha para a pessoa, que pode entrar
          na hora com essas permissões.
        </p>
        <Button type="submit" size="sm" disabled={!valid || create.isPending}>
          {create.isPending ? 'Criando…' : 'Criar acesso'}
        </Button>
      </div>
    </form>
  );
}

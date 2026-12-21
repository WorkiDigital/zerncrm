'use client';

import { plural } from '@/lib/utils';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useConfirm } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDateTypeActions, useDateTypes, useLeads } from '@/hooks/useCrm';
import type { DateType } from '@/lib/date-types';

function DateTypeRow({ type, count }: { type: DateType; count: number }) {
  const { update, remove } = useDateTypeActions();
  const { ask: askConfirm, dialog: confirmDialog } = useConfirm();
  const [name, setName] = useState(type.name);
  useEffect(() => setName(type.name), [type.name]);

  const saveName = () => {
    const next = name.trim();
    if (!next) return setName(type.name);
    if (next !== type.name) update.mutate({ id: type.id, patch: { name: next } });
  };

  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2.5">
      <Input
        aria-label="Nome do tipo de data"
        value={name}
        maxLength={30}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="h-8 min-w-40 flex-1"
      />
      <label className="flex flex-none items-center gap-1.5 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={type.date_only}
          onChange={(e) => update.mutate({ id: type.id, patch: { date_only: e.target.checked } })}
        />
        Só o dia (sem hora)
      </label>
      <span className="w-20 flex-none text-right text-xs tabular-nums text-muted-foreground">{plural(count, 'lead', 'leads')}</span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Excluir o tipo ${type.name}`}
        disabled={remove.isPending}
        onClick={async () => {
          if (count > 0) {
            await askConfirm({
              title: `“${type.name}” está em uso`,
              description: `${plural(count, 'lead usa', 'leads usam')} este tipo. Mude o tipo desses leads antes de excluir.`,
              confirmLabel: 'Entendi',
            });
            return;
          }
          const ok = await askConfirm({
            title: `Excluir o tipo “${type.name}”?`,
            confirmLabel: 'Excluir',
            destructive: true,
          });
          if (ok) remove.mutate(type.id);
        }}
      >
        <Trash2 className="size-4" />
      </Button>
      {confirmDialog}
    </li>
  );
}

/** Tipos de data do lead (Call, Reunião, Evento...): o administrador cria, renomeia e apaga. */
export function DateTypesPanel() {
  const { data: types = [] } = useDateTypes();
  const leads = useLeads();
  const { create } = useDateTypeActions();
  const [name, setName] = useState('');
  const [dateOnly, setDateOnly] = useState(false);

  const counts = useMemo(() => {
    const first = types[0]?.id;
    const map = new Map<string, number>();
    for (const l of leads.data ?? []) {
      // Lead sem tipo salvo conta para o primeiro da lista, que é o que a tela mostra para ele.
      const id = l.date_type_id ?? (l.call_at ? first : undefined);
      if (id) map.set(id, (map.get(id) ?? 0) + 1);
    }
    return map;
  }, [leads.data, types]);

  const add = () => {
    if (!name.trim()) return;
    const position = types.reduce((max, t) => Math.max(max, t.position), 0) + 1;
    create.mutate(
      { name, dateOnly, position },
      {
        onSuccess: () => {
          setName('');
          setDateOnly(false);
        },
      },
    );
  };

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight">Tipos de data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O que a data marcada no lead pode ser: call, reunião, o dia de um evento… Cada lead escolhe o seu tipo no
          painel; o título do campo e o aviso no cartão usam o nome daqui. O primeiro da lista é o padrão. Tipo em uso
          não pode ser excluído.
        </p>
      </div>
      {types.length > 0 && (
        <ul className="divide-y divide-[var(--chat-border)] rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)]">
          {types.map((t) => (
            <DateTypeRow key={t.id} type={t} count={counts.get(t.id) ?? 0} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--chat-border)] p-3">
        <Input
          aria-label="Nome do novo tipo de data"
          placeholder="Nome do novo tipo (ex.: Visita à clínica)"
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          className="h-8 min-w-40 flex-1"
        />
        <label className="flex flex-none items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={dateOnly} onChange={(e) => setDateOnly(e.target.checked)} />
          Só o dia (sem hora)
        </label>
        <Button size="sm" onClick={add} disabled={!name.trim() || create.isPending}>
          <Plus /> Adicionar tipo
        </Button>
      </div>
    </section>
  );
}

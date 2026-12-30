'use client';

import { Field, fieldClass } from '@/components/flows/fields';
import { MessagePreview } from '@/components/flows/message-preview';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTemplates } from '@/hooks/useTemplates';
import type { Moment } from '@/lib/flows/moment';
import type { FlowNodeData, FlowTemplate, TemplateParam } from '@/lib/flows/types';
import { cn } from '@/lib/utils';
import { bodyOf, usableInFlow, variablesOf } from '@/lib/whatsapp/template-draft';

type Fields = { key: string; label: string }[];

const NOTE: Record<Moment, { title: string; text: string }> = {
  comment: { title: 'Ajuste automático: primeira mensagem', text: 'A pessoa só comentou, então sai uma única mensagem. Coloque um botão ou peça uma resposta: é isso que abre as 24 horas.' },
  used: { title: 'A pessoa ainda não respondeu', text: 'A única mensagem para quem só comentou já saiu antes deste bloco. Coloque um botão ou uma Pergunta no bloco anterior.' },
  open: { title: 'Ajuste automático: janela aberta', text: 'A pessoa já respondeu. A mensagem sai normalmente, e cada nova resposta renova as 24 horas.' },
  closed: { title: 'O privado não sai aqui', text: 'Neste ponto já passaram 24 horas da última resposta, e o Instagram e o WhatsApp não entregam mensagem automática.' },
};
/** O caso que mais pede atenção manda no recado, quando dá para chegar no bloco por caminhos diferentes. */
export const mainMoment = (at?: Set<Moment>): Moment | null => (['closed', 'used', 'comment', 'open'] as const).find((m) => at?.has(m)) ?? null;

/** Mensagem no privado ou modelo do WhatsApp. A regra das 24 horas fica por conta do CRM. */
export function SendBy({ d, set, at }: { d: FlowNodeData; set: (p: FlowNodeData) => void; at?: Set<Moment> }) {
  const template = d.via === 'template';
  const moment = mainMoment(at);
  const note = moment && NOTE[moment];
  const bad = moment === 'closed' || moment === 'used';
  const choice = (on: boolean, label: string, help: string, pick: () => void) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={pick}
      className={cn('w-full rounded-lg border-2 px-3 py-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', on ? 'border-[var(--flow-gold)] bg-[var(--flow-lead-bg)]' : 'border-[var(--chat-border)]')}
    >
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block text-[13px] leading-snug text-muted-foreground">{help}</span>
    </button>
  );
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Enviar por</p>
      {choice(!template, 'Mensagem no privado', 'O CRM se adapta à janela de 24 horas.', () => set({ via: undefined }))}
      {choice(template, 'Modelo do WhatsApp', 'Para depois das 24 horas. Só modelo aprovado, com custo.', () => set({ via: 'template' }))}
      {!template && note && (
        <div role="status" className={cn('rounded-lg px-3 py-2.5 text-[13px] leading-normal', bad ? 'bg-destructive/10 text-destructive' : 'bg-[#2f6f4f]/10')}>
          <strong className="block font-semibold">{note.title}</strong>
          {note.text}
        </div>
      )}
      {!template && moment === 'closed' && (
        <Button type="button" className="h-11 w-full" onClick={() => set({ via: 'template' })}>
          Trocar para Modelo do WhatsApp
        </Button>
      )}
    </div>
  );
}

const sourceOf = (p: TemplateParam) => (p.from === 'field' ? `field:${p.value ?? ''}` : p.from);

export function TemplateForm({ d, set, fields }: { d: FlowNodeData; set: (p: FlowNodeData) => void; fields: Fields }) {
  const { templates, accountId, isLoading, isError } = useTemplates();
  const usable = (templates ?? []).filter(usableInFlow);
  const t = d.template;
  const key = t ? `${t.name}:${t.language}` : '';
  const pick = (value: string) => {
    const found = usable.find((x) => `${x.name}:${x.language}` === value);
    if (!found) return set({ template: undefined });
    const body = bodyOf(found);
    set({ template: { accountId, name: found.name, language: found.language, body, params: variablesOf(body).map((_v, i): TemplateParam => (i === 0 ? { from: 'name' } : { from: 'text', value: '' })) } });
  };
  const param = (i: number, p: TemplateParam) => set({ template: { ...(t as FlowTemplate), params: t!.params.map((x, j) => (j === i ? p : x)) } });
  const shown = (p: TemplateParam) => (p.from === 'name' ? 'Primeiro nome da pessoa' : p.from === 'text' ? (p.value ?? '') : (fields.find((f) => f.key === p.value)?.label ?? ''));
  return (
    <>
      <Field label="Modelo aprovado" hint={isError ? 'Não foi possível carregar os modelos.' : !isLoading && usable.length === 0 ? 'Nenhum modelo aprovado ainda. Crie em Flows › Modelos.' : undefined}>
        <select className={fieldClass} value={key} disabled={isLoading} onChange={(e) => pick(e.target.value)}>
          <option value="">{isLoading ? 'Carregando…' : 'Escolha o modelo'}</option>
          {usable.map((x) => (
            <option key={`${x.name}:${x.language}`} value={`${x.name}:${x.language}`}>
              {x.name}
            </option>
          ))}
          {t && !usable.some((x) => `${x.name}:${x.language}` === key) && <option value={key}>{t.name}</option>}
        </select>
      </Field>
      <Field label="Telefone" hint="Na pergunta do telefone, avise que você vai chamar no WhatsApp.">
        <select className={fieldClass} value={d.phoneField ?? ''} onChange={(e) => set({ phoneField: e.target.value || undefined })}>
          <option value="">O do canal, se for WhatsApp</option>
          {fields.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
          {d.phoneField && !fields.some((f) => f.key === d.phoneField) && <option value={d.phoneField}>{d.phoneField}</option>}
        </select>
      </Field>
      {t?.params.map((p, i) => (
        <div key={i} className="space-y-2">
          <Field label={`Variável {{${i + 1}}}`}>
            <select
              className={fieldClass}
              value={sourceOf(p)}
              onChange={(e) => param(i, e.target.value.startsWith('field:') ? { from: 'field', value: e.target.value.slice(6) } : e.target.value === 'name' ? { from: 'name' } : { from: 'text', value: '' })}
            >
              <option value="name">Primeiro nome da pessoa</option>
              <option value="text">Texto fixo</option>
              {fields.map((f) => (
                <option key={f.key} value={`field:${f.key}`}>
                  {f.label}
                </option>
              ))}
              {p.from === 'field' && !fields.some((f) => f.key === p.value) && <option value={sourceOf(p)}>{p.value}</option>}
            </select>
          </Field>
          {p.from === 'text' && <Input className="h-11 text-foreground" aria-label={`Texto da variável ${i + 1}`} placeholder="Exemplo: 7 de janeiro" maxLength={200} value={p.value ?? ''} onChange={(e) => param(i, { from: 'text', value: e.target.value })} />}
        </div>
      ))}
      {t && <MessagePreview body={t.body} values={t.params.map(shown)} buttons={[]} />}
    </>
  );
}

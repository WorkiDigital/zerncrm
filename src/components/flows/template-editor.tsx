'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { areaClass, Field, fieldClass } from '@/components/flows/fields';
import { MessagePreview } from '@/components/flows/message-preview';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { useTemplateActions } from '@/hooks/useTemplates';
import { draftProblems, MAX_BUTTONS, templateSlug, variablesOf, type DraftButton, type TemplateDraft } from '@/lib/whatsapp/template-draft';

const inputClass = 'h-11 text-foreground';
const BUTTONS: Record<DraftButton['type'], { label: string; hint: string; placeholder: string }> = {
  url: { label: 'Abre um site', hint: 'Endereço', placeholder: 'https://' },
  phone_number: { label: 'Liga para um telefone', hint: 'Telefone com DDD', placeholder: '11 90000-0000' },
  quick_reply: { label: 'Resposta rápida', hint: '', placeholder: '' },
};

/** Escreve o modelo com a prévia ao lado. Nada vai para a Meta sem o botão de enviar. */
export function TemplateEditor({ id, initial, taken, actions, canSubmit, onClose }: {
  id?: string;
  initial: TemplateDraft;
  /** Nomes que a conta já usa: a Meta não aceita repetir. */
  taken: Set<string>;
  actions: ReturnType<typeof useTemplateActions>;
  canSubmit: boolean;
  onClose: () => void;
}) {
  const [d, setD] = useState(initial);
  const [tried, setTried] = useState(false);
  const set = (p: Partial<TemplateDraft>) => setD((old) => ({ ...old, ...p }));
  const fixed = !!d.library;
  const vars = variablesOf(d.body);
  const problems = [...draftProblems(d), ...(taken.has(d.name) ? ['Já existe um modelo com esse nome.'] : [])];
  const busy = actions.save.isPending || actions.submit.isPending;
  const button = (i: number, p: Partial<DraftButton>) => set({ buttons: d.buttons.map((b, j) => (j === i ? { ...b, ...p } : b)) });

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{id ? 'Editar rascunho' : 'Novo modelo'}</DialogTitle>
          <DialogDescription>{fixed ? 'O texto é da biblioteca da Meta e não muda. Preencha o nome e o destino dos botões.' : 'A Meta analisa o texto antes de liberar o envio.'}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 space-y-3">
            <Field label="Nome" hint="Só a equipe vê. Letras minúsculas, números e _.">
              <Input className={inputClass} autoComplete="off" value={d.name} onChange={(e) => set({ name: templateSlug(e.target.value) })} />
            </Field>
            {!fixed && (
              <>
                <Field label="Categoria" hint={d.category === 'UTILITY' ? 'Para algo que a pessoa pediu, como uma inscrição ou consulta, sem oferta.' : 'Para convites, novidades e ofertas.'}>
                  <select className={fieldClass} value={d.category} onChange={(e) => set({ category: e.target.value as TemplateDraft['category'] })}>
                    <option value="UTILITY">Utilidade</option>
                    <option value="MARKETING">Marketing</option>
                  </select>
                </Field>
                <Field label="Título (opcional)">
                  <Input className={inputClass} maxLength={60} value={d.header} onChange={(e) => set({ header: e.target.value })} />
                </Field>
                <Field label="Mensagem">
                  <textarea className={areaClass} rows={6} maxLength={1024} value={d.body} onChange={(e) => set({ body: e.target.value })} />
                </Field>
                <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => set({ body: `${d.body}${d.body && !/\s$/.test(d.body) ? ' ' : ''}{{${vars.length + 1}}}` })}>
                  <Plus /> Variável
                </Button>
              </>
            )}
            {!fixed && vars.length > 0 && (
              <fieldset className="space-y-2 border-t border-[var(--chat-border)] pt-3">
                <legend className="float-left mb-2 text-sm font-medium">Exemplo de cada variável</legend>
                <div className="clear-both" />
                {vars.map((v, i) => (
                  <label key={i} className="flex items-center gap-2 text-sm">
                    <span className="w-12 flex-none text-muted-foreground">{`{{${v}}}`}</span>
                    <Input className={inputClass} value={d.examples[i] ?? ''} onChange={(e) => set({ examples: vars.map((_x, j) => (j === i ? e.target.value : (d.examples[j] ?? ''))) })} />
                  </label>
                ))}
              </fieldset>
            )}
            {!fixed && (
              <Field label="Rodapé (opcional)">
                <Input className={inputClass} maxLength={60} value={d.footer} onChange={(e) => set({ footer: e.target.value })} />
              </Field>
            )}
            {(!fixed || d.buttons.length > 0) && (
              <fieldset className="space-y-2 border-t border-[var(--chat-border)] pt-3">
                <legend className="float-left mb-2 text-sm font-medium">Botões</legend>
                <div className="clear-both" />
                {d.buttons.map((b, i) => (
                  <div key={i} className="relative space-y-2 rounded-lg border border-[var(--chat-border)] p-3">
                    {!fixed && (
                      <button type="button" aria-label={`Tirar o botão ${b.text || i + 1}`} onClick={() => set({ buttons: d.buttons.filter((_b, j) => j !== i) })} className="absolute top-1 right-1 grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                        <X className="size-4" />
                      </button>
                    )}
                    {fixed ? (
                      <p className="text-sm font-medium">{b.text}</p>
                    ) : (
                      <>
                        <Field label="Nome do botão" className="pr-8">
                          <Input className={inputClass} maxLength={25} value={b.text} onChange={(e) => button(i, { text: e.target.value })} />
                        </Field>
                        <Field label="Ao tocar">
                          <select className={fieldClass} value={b.type} onChange={(e) => button(i, { type: e.target.value as DraftButton['type'], value: '' })}>
                            {Object.entries(BUTTONS).map(([k, x]) => (
                              <option key={k} value={k}>
                                {x.label}
                              </option>
                            ))}
                          </select>
                        </Field>
                      </>
                    )}
                    {b.type !== 'quick_reply' && (
                      <Field label={BUTTONS[b.type].hint}>
                        <Input className={inputClass} type={b.type === 'url' ? 'url' : 'tel'} placeholder={BUTTONS[b.type].placeholder} value={b.value} onChange={(e) => button(i, { value: e.target.value })} />
                      </Field>
                    )}
                  </div>
                ))}
                {!fixed && d.buttons.length < MAX_BUTTONS && (
                  <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => set({ buttons: [...d.buttons, { type: 'url', text: '', value: '' }] })}>
                    <Plus /> Botão
                  </Button>
                )}
              </fieldset>
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium">Como a pessoa recebe</p>
            <MessagePreview header={d.header} body={d.body} footer={d.footer} values={d.examples} buttons={d.buttons.map((b) => b.text)} />
          </div>
        </div>
        {tried && problems.length > 0 && (
          <ul role="alert" className="space-y-1 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" className="h-11" disabled={busy || !d.name} onClick={() => actions.save.mutate({ id, draft: d }, { onSuccess: onClose })}>
            Salvar rascunho
          </Button>
          <Button
            className="h-11"
            disabled={busy || !canSubmit}
            onClick={() => {
              setTried(true);
              if (!problems.length) actions.submit.mutate({ id, draft: d }, { onSuccess: onClose });
            }}
          >
            {actions.submit.isPending ? 'Enviando…' : 'Enviar para a Meta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { ExternalLink, List } from 'lucide-react';
import { forChannel, LIST_BUTTON } from '@/lib/flows/message';
import type { FlowNodeData, FlowPlatform } from '@/lib/flows/types';
import { fillVariables } from '@/lib/whatsapp/template-draft';

/** Balão do WhatsApp com o modelo preenchido. */
export function MessagePreview({ header, body, footer, values, buttons }: { header?: string; body: string; footer?: string; values: string[]; buttons: string[] }) {
  return (
    <div className="rounded-xl bg-[var(--wa-bg)] p-3">
      <div className="overflow-hidden rounded-lg rounded-tl-none bg-[var(--wa-in)] text-sm shadow-xs">
        <div className="space-y-1.5 px-3 py-2">
          {header && <p className="font-semibold break-words">{header}</p>}
          <p className="break-words whitespace-pre-wrap">{fillVariables(body, values) || <span className="text-muted-foreground">Escreva a mensagem</span>}</p>
          {footer && <p className="text-xs text-[var(--wa-meta)]">{footer}</p>}
        </div>
        {buttons.map((b, i) => (
          <p key={i} className="border-t border-[var(--chat-border)] px-3 py-2.5 text-center font-medium text-[#0b6e99] dark:text-[#53bdeb]">
            {b || 'Botão'}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Como as opções do bloco chegam para a pessoa: as mesmas regras do envio de verdade. */
export function OptionsPreview({ d, platform }: { d: FlowNodeData; platform: FlowPlatform }) {
  const options = (d.options ?? []).filter((o) => o.title.trim());
  const last = d.messages?.at(-1);
  const text = last?.text?.trim() || 'Seu texto aparece aqui';
  if (!options.length) return null;
  const whatsapp = platform === 'whatsapp';
  const quick = d.optionStyle === 'quick' && options.every((o) => o.url === undefined);
  const items = options.map((o) => ({ title: o.title, url: o.url === undefined ? undefined : o.url || 'https://', payload: o.id }));
  const m = forChannel(platform, quick ? { text, quickReplies: items } : { text, buttons: items });
  const taps = [...(m.buttons ?? []), ...(m.quickReplies ?? [])] as { title: string; url?: string }[];
  const rounded = !whatsapp && quick;
  const row = 'flex items-center justify-center gap-1.5 border-t border-[var(--chat-border)] px-3 py-2.5 font-medium text-[#0b6e99] dark:text-[#53bdeb]';
  const note = !whatsapp
    ? null
    : m.as === 'list'
      ? 'Com 4 opções ou mais, o WhatsApp mostra uma lista: a pessoa toca e escolhe. Quem digitar o número da posição também é entendido.'
      : m.as === 'link'
        ? 'Um link sozinho vira botão. Ao tocar, a página abre.'
        : options.some((o) => o.url !== undefined)
          ? 'O WhatsApp só aceita botão de link quando ele está sozinho. Aqui o link vai escrito no texto.'
          : null;
  return (
    <div className="space-y-2" aria-live="polite">
      <p className="text-xs text-muted-foreground">Como aparece no {whatsapp ? 'WhatsApp' : 'Instagram'}</p>
      <div className="space-y-2 rounded-xl bg-[var(--wa-bg)] p-3 text-sm">
        <div className="overflow-hidden rounded-lg rounded-tl-none bg-[var(--wa-in)] shadow-xs">
          <p className="px-3 py-2 break-words whitespace-pre-wrap">{m.text}</p>
          {m.as === 'list' ? (
            <p className={row}>
              <List className="size-4" aria-hidden /> {LIST_BUTTON}
            </p>
          ) : (
            !rounded &&
            taps.map((b, i) => (
              <p key={i} className={row}>
                {b.url && <ExternalLink className="size-3.5" aria-label="abre um link" />} {b.title}
              </p>
            ))
          )}
        </div>
        {m.as === 'list' && (
          <div className="overflow-hidden rounded-lg bg-[var(--wa-in)] shadow-xs">
            <p className="px-3 py-2 text-xs text-[var(--wa-meta)]">Ao tocar, abre a lista</p>
            {taps.map((b, i) => (
              <p key={i} className="flex items-center justify-between gap-3 border-t border-[var(--chat-border)] px-3 py-2.5">
                {b.title}
                <span className="size-4 flex-none rounded-full border-2 border-[var(--wa-meta)]" aria-hidden />
              </p>
            ))}
          </div>
        )}
        {rounded && (
          <div className="flex flex-wrap gap-1.5">
            {taps.map((b, i) => (
              <span key={i} className="rounded-full border border-[var(--chat-border)] bg-[var(--wa-in)] px-3 py-1.5">
                {b.title}
              </span>
            ))}
          </div>
        )}
      </div>
      {note && <p className="text-[13px] leading-normal text-muted-foreground">{note}</p>}
    </div>
  );
}

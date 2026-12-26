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

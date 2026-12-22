import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function Disclosure({ title, hint, badge, children, defaultOpen = false }: { title: string; hint?: string; badge?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return <details open={defaultOpen} className="group rounded-lg border border-[var(--chat-border)]">
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-3 hover:bg-[var(--chat-hover)] focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
      <span className="flex flex-none items-center gap-2">{badge}<ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" /></span>
    </summary>
    <div className="border-t border-[var(--chat-border)] p-3">{children}</div>
  </details>;
}

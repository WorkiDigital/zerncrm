'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { Check, MessageCircle, Monitor, Moon, Palette, RotateCcw, Send, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/confirm-dialog';
import { useAppearance, useThemeMode } from '@/hooks/useAppearance';
import { appearanceTokens, normalizeAppearance, PALETTES, paletteColors, paletteLabel, type Appearance } from '@/lib/appearance';
import { cn } from '@/lib/utils';

const MODES = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
] as const;

export function AppearancePanel() {
  const { effective, profile, organization, isAdmin, databaseReady, loading, unavailable, saveProfile, saveOrg } = useAppearance();
  const { mode, dark, selectMode } = useThemeMode();
  const [draft, setDraft] = useState<Appearance | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState('#276D79');
  const { ask, dialog } = useConfirm();
  const selected = draft ?? effective;
  const busy = saveProfile.isPending || saveOrg.isPending;
  const tokens = appearanceTokens(selected, dark) as CSSProperties;
  const identical = selected.palette === effective.palette && selected.custom_color === effective.custom_color;
  useEffect(() => { if (effective.custom_color) setCustom(effective.custom_color); }, [effective.custom_color]);

  function apply(value: Appearance | null) {
    saveProfile.mutate(value, {
      onSuccess: ({ deviceOnly }) => { setDraft(null); toast.success(deviceOnly ? 'Paleta aplicada neste aparelho' : value ? 'Paleta aplicada ao seu perfil' : 'Padrão da organização restaurado'); },
      onError: (e) => toast.error(e.message),
    });
  }
  async function setDefault() {
    const ok = await ask({ title: 'Definir paleta padrão do CRM?', description: 'Afeta quem segue o padrão da organização. Quem escolheu uma paleta pessoal mantém a sua preferência.', confirmLabel: 'Definir padrão' });
    if (ok) saveOrg.mutate(selected, { onSuccess: () => toast.success('Padrão da organização salvo'), onError: (e) => toast.error(e.message) });
  }
  function changeCustom(value: string) {
    setCustom(value);
    const next = normalizeAppearance({ palette: 'custom', custom_color: value });
    if (next) setDraft(next);
  }
  const isValid = !customOpen || selected.palette !== 'custom' || normalizeAppearance({ palette: 'custom', custom_color: custom }) !== null;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">A paleta é independente do modo de aparência.</p>
        <span className="rounded-md bg-[var(--chat-input)] px-2 py-1 text-xs text-muted-foreground">Padrão: {paletteLabel(organization)}</span>
      </div>
      {unavailable && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">A configuração sincronizada ainda não está disponível. Você pode aplicar uma paleta neste aparelho; o padrão da organização exige a migração de aparência.</p>}
      <div className="grid gap-4 xl:grid-cols-[1.3fr_.9fr]">
        <div className="min-w-0 space-y-4">
          <section className="rounded-xl border border-[var(--chat-border)] p-4">
            <h3 className="font-semibold">Modo de aparência</h3>
            <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Modo de aparência">
              {MODES.map(({ value, label, icon: Icon }) => <Button key={value} variant="outline" aria-pressed={mode === value} className={cn('h-10 min-w-0 px-2', mode === value && 'border-[var(--inbox-selected-border)] bg-[var(--inbox-selected)] text-primary')} onClick={() => selectMode(value)}><Icon className="size-4" /> {label}</Button>)}
            </div>
          </section>
          <section className="rounded-xl border border-[var(--chat-border)]">
            <div className="p-4 pb-3"><h3 className="font-semibold">Paletas de cores</h3><p className="mt-1 text-xs text-muted-foreground">Escolha uma combinação para todo o CRM.</p></div>
            <div role="group" aria-label="Paleta de cores" className="grid grid-cols-2 gap-2 px-4 pb-4 md:grid-cols-3">
              {PALETTES.map((p) => <button type="button" key={p.id} aria-pressed={selected.palette === p.id} onClick={() => { setCustomOpen(false); setDraft({ palette: p.id, custom_color: null }); }} className={cn('min-w-0 space-y-2 rounded-lg border border-[var(--chat-border)] p-3 text-left text-xs transition-colors hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-ring', selected.palette === p.id && 'border-primary ring-1 ring-primary')}>
                <span className="flex items-center justify-between gap-1"><span className="truncate font-semibold">{p.label}</span>{selected.palette === p.id ? <Check className="size-3.5 flex-none text-primary" /> : <span className="size-3.5 flex-none rounded-full border border-muted-foreground/50" />}</span>
                <span className="flex h-8 overflow-hidden rounded-md border border-[var(--chat-border)]">{p.colors.map((c) => <span key={c} className="flex-1" style={{ backgroundColor: c }} />)}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{organization.palette === p.id ? 'Padrão da organização' : p.colors[0]}</span>
              </button>)}
            </div>
            <div className="space-y-3 border-t border-[var(--chat-border)] p-4">
              <div className="flex flex-wrap items-center gap-3"><Palette className="size-5 text-primary" /><div className="min-w-0 flex-1"><p className="text-sm font-medium">Personalizar cor</p><p className="text-xs text-muted-foreground">Cores complementares e contraste calculados automaticamente.</p></div><Button variant="outline" size="sm" aria-expanded={customOpen} onClick={() => { if (!customOpen) { setDraft({ palette: 'custom', custom_color: normalizeAppearance({ palette: 'custom', custom_color: custom })?.custom_color ?? '#276D79' }); } setCustomOpen(!customOpen); }}>{customOpen ? 'Recolher' : 'Configurar'}</Button></div>
              {customOpen && <div className="flex items-center gap-3"><label className="text-xs font-medium" htmlFor="brand-color">Cor principal</label><input id="brand-color" aria-label="Cor principal" type="color" className="h-10 w-12 rounded border border-[var(--chat-border)]" value={normalizeAppearance({ palette: 'custom', custom_color: custom })?.custom_color ?? '#276D79'} onChange={(e) => changeCustom(e.target.value)} /><input aria-label="Código hexadecimal da cor" className="h-10 w-28 rounded-lg border bg-background px-2 text-sm" value={custom} maxLength={7} onChange={(e) => changeCustom(e.target.value)} aria-invalid={!normalizeAppearance({ palette: 'custom', custom_color: custom })} /><span className="flex h-8 flex-1 overflow-hidden rounded-md border">{paletteColors(selected).map((c, i) => <span key={i} className="flex-1" style={{ backgroundColor: c }} />)}</span></div>}
              {!isValid && <p className="text-xs text-destructive">Informe uma cor no formato #RRGGBB.</p>}
            </div>
          </section>
        </div>
        <section className="min-w-0 rounded-xl border border-[var(--chat-border)] p-4" style={tokens} aria-label="Prévia da paleta">
          <h3 className="font-semibold">Prévia em tempo real</h3><p className="mt-1 text-xs text-muted-foreground">Veja as cores nos componentes antes de aplicar.</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-[var(--chat-border)] bg-[var(--chat-canvas)]">
            <div className="flex items-center gap-2 border-b border-[var(--chat-border)] bg-[var(--chat-surface)] p-2 text-xs font-semibold"><span className="grid size-6 place-items-center rounded-md bg-[var(--brand-action)] text-[var(--brand-action-fg)]">Z</span>ZernCRM<span className="ml-auto rounded bg-[var(--brand-selected)] px-2 py-1 text-[var(--brand-primary)]"><MessageCircle className="mr-1 inline size-3" />Conversas</span></div>
            <div className="space-y-3 p-3">
              <h4 className="text-sm font-semibold">Conversas <span className="rounded bg-[var(--brand-selected)] px-1.5 text-xs text-[var(--brand-primary)]">3</span></h4>
              <div className="flex items-center gap-2 rounded-lg border border-[var(--brand-selected-border)] border-l-3 border-l-[var(--brand-primary)] bg-[var(--brand-selected)] p-2"><div className="grid size-9 flex-none place-items-center rounded-full bg-[var(--brand-action)] text-xs text-[var(--brand-action-fg)]">AM</div><div className="min-w-0 flex-1 text-xs"><b>Ana Martins</b><p className="truncate text-muted-foreground">Olá! Gostaria de saber mais.</p></div></div>
              <div className="w-fit rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-2 text-xs">Olá! Gostaria de saber mais.</div><div className="ml-auto w-fit rounded-lg bg-emerald-100 p-2 text-xs text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">Claro! Como podemos ajudar?</div>
              <div className="flex items-center gap-2 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface)] p-2 text-xs text-muted-foreground"><span className="flex-1 truncate">Digite uma mensagem…</span><span className="flex items-center gap-1 rounded bg-[var(--brand-action)] px-2 py-1 text-[var(--brand-action-fg)]"><Send className="size-3" />Enviar</span></div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2"><div className="rounded-lg border p-2 text-xs"><span className="text-muted-foreground">Etapa</span><p className="mt-1 font-medium">Novo lead</p></div><div className="rounded-lg border p-2 text-xs"><span className="text-muted-foreground">Conexão</span><p className="mt-1 font-medium text-emerald-700 dark:text-emerald-400">● Conectado</p></div></div>
          <p className="mt-3 text-xs text-muted-foreground">As cores de sucesso, alerta, erro e etapas do funil não são alteradas pela paleta.</p>
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" disabled={busy || loading || (!profile && !draft)} onClick={() => apply(null)}><RotateCcw /> Restaurar padrão</Button>
        <div className="ml-auto flex flex-wrap gap-2">
          {isAdmin && <Button variant="outline" disabled={!databaseReady || busy || !isValid} onClick={() => void setDefault()}>Definir como padrão do CRM</Button>}
          <Button className="bg-[var(--inbox-action-bg)] text-[var(--inbox-action-fg)] hover:opacity-90" disabled={busy || loading || identical || !isValid} onClick={() => apply(selected)}><Check />{busy ? 'Salvando…' : databaseReady ? 'Aplicar ao meu perfil' : 'Aplicar neste aparelho'}</Button>
        </div>
      </div>{dialog}
    </div>
  );
}

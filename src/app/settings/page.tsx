'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bell, Bot, ChartNoAxesCombined, MessageCircle, Plug, RefreshCw, SlidersHorizontal, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  classifyApiError,
  InboxAddonScreen,
  SetupScreen,
} from '@/components/error-screens';
import { PlatformIcon, PLATFORM_LABELS } from '@/components/platform-icon';
import { McpPanel } from '@/components/mcp/mcp-panel';
import { LoginBrandPanel } from '@/components/settings/login-brand-panel';
import { FormsPanel } from '@/components/meta/forms-panel';
import { MetaPanel } from '@/components/meta/meta-panel';
import { PushPanel } from '@/components/push-panel';
import { WhatsAppBusinessPanel } from '@/components/settings/whatsapp-business-panel';
import { MobileTabBar } from '@/components/mobile-tab-bar';
import { CrmNav } from '@/components/pipeline/crm-nav';
import { AppearancePanel } from '@/components/settings/appearance-panel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useMe } from '@/hooks/useCrm';
import { getSoundPref, setSoundPref } from '@/lib/notifications';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAccounts, useSaveSettings } from '@/hooks/useAccounts';
import { cn } from '@/lib/utils';
import type { Account, Profile } from '@/lib/types';

interface ProfileGroup {
  id: string;
  name: string;
  accounts: Account[];
}

function groupByProfile({
  accounts,
  profiles,
}: {
  accounts: Account[];
  profiles: Profile[];
}): ProfileGroup[] {
  const namesById = new Map(profiles.map((p) => [p._id, p.name]));
  const groups = new Map<string, ProfileGroup>();
  for (const account of accounts) {
    const ref = account.profileId;
    const id = typeof ref === 'string' ? ref : (ref?._id ?? 'default');
    const name =
      (typeof ref === 'object' && ref !== null ? ref.name : namesById.get(id)) || 'Padrão';
    const group = groups.get(id) ?? { id, name, accounts: [] };
    group.accounts.push(account);
    groups.set(id, group);
  }
  return [...groups.values()];
}

function AccountCard({
  account,
  checked,
  onToggle,
}: {
  account: Account;
  checked: boolean;
  onToggle: () => void;
}) {
  const label = PLATFORM_LABELS[account.platform];
  return (
    <div
      className={cn(
        'rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4 transition-shadow hover:shadow-sm',
        !checked && 'opacity-60',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative flex-none">
            {account.profilePicture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={account.profilePicture}
                alt={account.displayName ?? account.username ?? label}
                className="size-10 rounded-lg object-cover"
              />
            ) : (
              <div className="flex size-10 items-center justify-center rounded-lg bg-[var(--chat-input)]">
                <PlatformIcon platform={account.platform} className="size-5" />
              </div>
            )}
            <div className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-[var(--chat-surface)] bg-background">
              <PlatformIcon platform={account.platform} className="size-3" />
            </div>
          </div>

          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              {account.displayName || account.username || label}
            </p>
            {account.username && (
              <p className="truncate text-xs text-muted-foreground">@{account.username}</p>
            )}
            <p className="mt-0.5 text-[10px] text-muted-foreground">{label}</p>
          </div>
        </div>

        <label className="flex-none cursor-pointer p-1" title={checked ? 'Parar de acompanhar' : 'Acompanhar'}>
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            aria-label={checked ? 'Parar de acompanhar esta conta' : 'Acompanhar esta conta'}
            className="size-4 accent-primary"
          />
        </label>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium',
            checked ? 'bg-green-100 text-green-700' : 'bg-[var(--chat-input)] text-muted-foreground',
          )}
        >
          <span className={cn('size-1.5 rounded-full', checked ? 'bg-green-500' : 'bg-muted-foreground')} />
          {checked ? 'Acompanhada' : 'Não acompanhada'}
        </span>
      </div>
    </div>
  );
}

const SECTIONS = [
  { value: 'conexoes', label: 'Conexões', description: 'Selecione as contas cujas conversas devem aparecer no CRM.', icon: Plug },
  { value: 'whatsapp', label: 'WhatsApp', description: 'Gerencie seus canais e instâncias de atendimento.', icon: MessageCircle },
  { value: 'meta', label: 'Meta Ads', description: 'Configure formulários e eventos de conversão.', icon: ChartNoAxesCombined },
  { value: 'assistente', label: 'Inteligência artificial', description: 'Conecte assistentes externos com permissões individuais.', icon: Bot },
  { value: 'notificacoes', label: 'Notificações', description: 'Defina como deseja receber avisos de novas mensagens.', icon: Bell },
  { value: 'personalizacao', label: 'Personalização', description: 'Ajuste a identidade e a aparência do CRM.', icon: SlidersHorizontal },
] as const;
type Section = (typeof SECTIONS)[number]['value'];

function SoundSettings() {
  const [sound, setSound] = useState(true);
  useEffect(() => { setSound(getSoundPref()); }, []);
  return <section className="mt-6 space-y-2"><h2 className="text-base font-semibold">Sons e alertas</h2><div className="flex items-center gap-3 rounded-xl border border-[var(--chat-border)] p-4"><Volume2 className="size-5 text-muted-foreground" /><div className="min-w-0 flex-1"><p className="text-sm font-medium">Som de nova mensagem</p><p className="text-xs text-muted-foreground">Reproduzir um aviso sonoro para novas conversas.</p></div><button type="button" role="switch" aria-label="Som de nova mensagem" aria-checked={sound} onClick={() => { setSoundPref(!sound); setSound(!sound); }} className={cn('flex h-6 w-11 shrink-0 items-center rounded-full p-1 focus-visible:ring-2 focus-visible:ring-ring', sound ? 'justify-end bg-primary' : 'bg-muted-foreground/30')}><span className="size-4 rounded-full bg-white shadow-sm" /></button></div></section>;
}

function SettingsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const requested = params.get('tab');
  const tab: Section = SECTIONS.some((s) => s.value === requested) ? requested as Section : 'conexoes';
  const section = SECTIONS.find((s) => s.value === tab)!;
  const [visited, setVisited] = useState<Section[]>([tab]);
  useEffect(() => { setVisited((current) => current.includes(tab) ? current : [...current, tab]); }, [tab]);
  function setTab(value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === 'conexoes') next.delete('tab'); else next.set('tab', value);
    router.replace(next.size ? pathname + '?' + next.toString() : pathname, { scroll: false });
  }
  const [waTab, setWaTab] = useState('openwa');
  const [metaTab, setMetaTab] = useState('conversions');
  const [brandTab, setBrandTab] = useState('appearance');

  const { accounts, profiles, selectedAccountIds, isLoading, isFetching, error, refetch } =
    useAccounts();
  const saveSettings = useSaveSettings();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);

  // Sync local selection from server data, but never clobber in-progress edits
  // (background refetches land while the user is toggling checkboxes).
  useEffect(() => {
    if (isLoading || error || dirty) return;
    setSelectedIds(selectedAccountIds);
  }, [isLoading, error, dirty, selectedAccountIds]);

  const groups = useMemo(() => groupByProfile({ accounts, profiles }), [accounts, profiles]);

  const errorScreen = classifyApiError(error);
  if (errorScreen === 'setup') return <SetupScreen />;
  if (errorScreen === 'addon') return <InboxAddonScreen trialAvailable={error?.trialAvailable} />;

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    );
    setDirty(true);
  };

  const save = () => {
    saveSettings.mutate(selectedIds, {
      onSuccess: () => {
        setDirty(false);
        toast.success('Configurações salvas');
      },
      onError: (err) => {
        toast.error(err instanceof Error ? err.message : 'Não foi possível salvar as configurações');
      },
    });
  };

  const official = accounts.filter((a) => a.platform === 'whatsapp' && !a._id.startsWith('openwa:'));
  const show = (value: Section) => tab === value || visited.includes(value);
  const contentClass = "min-w-0 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4 sm:p-6 lg:p-7 data-[state=inactive]:hidden";
  return (
    <div className="crm-settings flex h-full flex-col bg-[var(--chat-canvas)] text-foreground">
      <CrmNav active="settings" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8 lg:py-8">
          <header className="mb-6"><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Configurações</h1><p className="mt-1 text-sm text-muted-foreground">Gerencie suas integrações e preferências.</p></header>
          <Tabs value={tab} onValueChange={setTab} className="grid min-w-0 gap-4 lg:grid-cols-[15.5rem_minmax(0,1fr)]" orientation="vertical">
            <TabsList aria-label="Seções de configurações" className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-2 lg:flex-col lg:items-stretch lg:p-3">
              {SECTIONS.map(({ value, label, icon: Icon }) => <TabsTrigger key={value} value={value} className="h-12 flex-none justify-start gap-3 rounded-lg px-3 text-sm font-medium data-[state=active]:border-l-primary data-[state=active]:bg-[var(--inbox-selected)] data-[state=active]:text-primary data-[state=active]:shadow-none"><Icon className="size-4.5" />{label}</TabsTrigger>)}
            </TabsList>
            {SECTIONS.map(({ value }) => <TabsContent key={value} value={value} forceMount className={contentClass}>
              {show(value) && <>
                <header className="mb-6"><h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{value === tab ? section.label : SECTIONS.find((s) => s.value === value)!.label}</h2><p className="mt-1 text-sm text-muted-foreground">{SECTIONS.find((s) => s.value === value)!.description}</p></header>
                {value === 'conexoes' && (
        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-base font-semibold">Contas acompanhadas</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                As conversas são carregadas somente das contas marcadas.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => refetch({ refresh: true })}
              disabled={isFetching}
              aria-label="Atualizar contas"
            >
              <RefreshCw className={cn('size-4', isFetching && 'animate-spin')} />
              Atualizar contas
            </Button>
          </div>

          <div className="mt-3">
            {isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }, (_, i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-xl" />
                ))}
              </div>
            ) : accounts.length === 0 ? (
              <p className="rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4 text-sm text-muted-foreground">
                Nenhuma conta conectada. Conecte o número no{' '}
                <a
                  href="https://zernio.com"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  painel do Zernio
                </a>{' '}
                primeiro.
              </p>
            ) : (
              <div className="space-y-4">
                {groups.map((group) => (
                  <div key={group.id}>
                    {groups.length > 1 && (
                      <h3 className="mb-2 text-xs font-medium text-muted-foreground">{group.name}</h3>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {group.accounts.map((account) => (
                        <AccountCard
                          key={account._id}
                          account={account}
                          checked={selectedIds.includes(account._id)}
                          onToggle={() => toggle(account._id)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3">
            <span className="mr-auto text-xs text-muted-foreground">{selectedIds.length} de {accounts.length} selecionadas</span>
            {!isLoading && accounts.length > 0 && selectedIds.length === 0 && (
              <p className="text-xs text-muted-foreground">Selecione pelo menos uma conta.</p>
            )}
            <Button onClick={save} disabled={!dirty || selectedIds.length === 0 || saveSettings.isPending}>
              {saveSettings.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </section>
                )}
                {value === 'whatsapp' && <Tabs value={waTab} onValueChange={setWaTab}>
                  <TabsList aria-label="Tipo de WhatsApp" className="h-auto max-w-full flex-wrap justify-start"><TabsTrigger value="openwa" className="px-3 py-2">WhatsApp Business (OpenWA)</TabsTrigger><TabsTrigger value="official" className="px-3 py-2">API oficial</TabsTrigger></TabsList>
                  <TabsContent value="openwa" forceMount className="data-[state=inactive]:hidden">{isAdmin ? <WhatsAppBusinessPanel active={tab === 'whatsapp' && waTab === 'openwa'} /> : <p className="mt-4 text-sm text-muted-foreground">O gerenciamento de instâncias é exclusivo dos administradores.</p>}</TabsContent>
                  <TabsContent value="official"><section className="mt-4 space-y-3"><h3 className="font-semibold">Contas oficiais</h3><p className="text-xs text-muted-foreground">Os números oficiais são conectados pela Zernio. Selecione as contas acompanhadas em Conexões.</p><div className="divide-y rounded-xl border border-[var(--chat-border)]">{official.length ? official.map((a) => <div key={a._id} className="flex items-center gap-3 p-4"><PlatformIcon platform="whatsapp" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.displayName || a.username || a._id}</p><p className="text-xs text-muted-foreground">WhatsApp oficial · Zernio</p></div><span className="rounded-md bg-[var(--chat-input)] px-2 py-1 text-xs">{selectedIds.includes(a._id) ? 'Acompanhada' : 'Não acompanhada'}</span></div>) : <p className="p-4 text-sm text-muted-foreground">Nenhuma conta oficial encontrada.</p>}</div><Button asChild variant="outline"><a href="https://zernio.com" target="_blank" rel="noreferrer">Abrir Zernio</a></Button></section></TabsContent>
                </Tabs>}
                {value === 'meta' && <Tabs value={metaTab} onValueChange={setMetaTab}><TabsList><TabsTrigger value="conversions">Conversões</TabsTrigger><TabsTrigger value="forms">Formulários</TabsTrigger></TabsList><TabsContent value="conversions" forceMount className="data-[state=inactive]:hidden"><MetaPanel /></TabsContent><TabsContent value="forms" forceMount className="data-[state=inactive]:hidden"><FormsPanel /></TabsContent></Tabs>}
                {value === 'assistente' && <McpPanel />}
                {value === 'notificacoes' && <><PushPanel /><SoundSettings /><section className="mt-6 rounded-xl border border-[var(--chat-border)] p-4"><h3 className="text-sm font-semibold">Usar no celular</h3><p className="mt-2 text-xs leading-relaxed text-muted-foreground">No iPhone, abra no Safari, toque em Compartilhar e selecione “Adicionar à Tela de Início”. Habilite as notificações no app instalado.</p></section></>}
                {value === 'personalizacao' && <Tabs value={isAdmin ? brandTab : 'appearance'} onValueChange={setBrandTab}><TabsList><TabsTrigger value="appearance">Aparência</TabsTrigger>{isAdmin && <TabsTrigger value="login">Tela de entrada</TabsTrigger>}</TabsList><TabsContent value="appearance" forceMount className="data-[state=inactive]:hidden"><AppearancePanel /></TabsContent>{isAdmin && <TabsContent value="login" forceMount className="data-[state=inactive]:hidden"><LoginBrandPanel /></TabsContent>}</Tabs>}
              </>}
            </TabsContent>)}
          </Tabs>
          <p className="mt-6 text-center text-xs text-muted-foreground">O unified-inbox, base deste painel, é código aberto: <a className="hover:underline" href="https://github.com/zernio-dev/unified-inbox" target="_blank" rel="noreferrer">github.com/zernio-dev/unified-inbox</a></p>
        </main>
      </div>
      <MobileTabBar />
    </div>
  );
}

export default function SettingsPage() {
  return <Suspense fallback={<Skeleton className="m-4 h-64" />}><SettingsContent /></Suspense>;
}

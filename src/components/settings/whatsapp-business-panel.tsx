'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, MessageCircle, Plus, QrCode, RefreshCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMe } from '@/hooks/useCrm';
import { cn } from '@/lib/utils';

type SessionStatus =
  | 'created'
  | 'initializing'
  | 'qr_ready'
  | 'authenticating'
  | 'ready'
  | 'disconnected'
  | 'action_required'
  | 'failed'
  | 'not_found';

interface Instance {
  session_id: string;
  name: string;
  created_at: string;
  show_groups?: boolean;
}

interface InstanceLive {
  status?: SessionStatus;
  phone?: string | null;
  pushName?: string | null;
  lastError?: string | null;
  qr?: string | null;
  error?: string;
}

const STATUS_LABEL: Record<SessionStatus, string> = {
  created: 'Criada, aguardando conectar',
  initializing: 'Preparando…',
  qr_ready: 'Aguardando leitura do QR',
  authenticating: 'Conectando…',
  ready: 'Conectado',
  disconnected: 'Desconectado',
  action_required: 'Precisa de atenção',
  failed: 'Falhou',
  not_found: 'Sessão não existe mais no servidor',
};

const POLL_FAST_MS = 3000;
const POLL_SLOW_MS = 15000;

function InstanceCard({ instance, onDeleted, onGroupsChanged, active }: { instance: Instance; onDeleted: () => void; onGroupsChanged: () => void; active: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [live, setLive] = useState<InstanceLive | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showGroups, setShowGroups] = useState(instance.show_groups !== false);
  const [savingGroups, setSavingGroups] = useState(false);

  async function toggleGroups() {
    const next = !showGroups;
    setSavingGroups(true);
    setShowGroups(next);
    try {
      const res = await fetch(`/api/openwa/instances/${instance.session_id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ showGroups: next }),
      });
      if (!res.ok) throw new Error(((await res.json()) as { error?: string }).error || 'Algo deu errado');
      toast.success(next ? 'Os grupos voltam a aparecer nas conversas.' : 'Os grupos não aparecem mais nas conversas.');
      onGroupsChanged();
    } catch (err) {
      setShowGroups(!next);
      toast.error(err instanceof Error ? err.message : 'Algo deu errado');
    } finally {
      setSavingGroups(false);
    }
  }

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/openwa/instances/${instance.session_id}`, { cache: 'no-store' });
      const json = (await res.json()) as InstanceLive;
      if (!res.ok) throw new Error('Falha ao consultar.');
      setLive(json);
      return json;
    } catch {
      setLive({ error: 'Falha ao consultar.' });
      return null;
    }
  }, [instance.session_id]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    async function tick() {
      const json = await refresh();
      if (cancelled) return;
      const fast = json?.status === 'qr_ready' || json?.status === 'initializing' || json?.status === 'authenticating';
      timer.current = setTimeout(tick, fast ? POLL_FAST_MS : POLL_SLOW_MS);
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh, active]);

  async function action(kind: 'start' | 'logout') {
    setBusy(true);
    try {
      const res = await fetch(`/api/openwa/instances/${instance.session_id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: kind }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Algo deu errado');
      if (kind === 'start') { setExpanded(true); toast.success('Pedido um QR novo.'); }
      if (kind === 'logout') toast.success('Desconectado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Algo deu errado');
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  async function deleteInstance() {
    setBusy(true);
    try {
      const res = await fetch(`/api/openwa/instances/${instance.session_id}`, { method: 'DELETE' });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Algo deu errado');
      toast.success('Instância excluída.');
      onDeleted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Algo deu errado');
      setBusy(false);
    } finally {
      setConfirmDelete(false);
    }
  }

  const status = live?.status;
  const isReady = status === 'ready';
  const isGone = status === 'not_found';
  const showQr = (status === 'qr_ready' || status === 'initializing') && live?.qr;
  const dotTone = isReady ? 'bg-emerald-500' : status === 'failed' || isGone || live?.error ? 'bg-destructive' : 'bg-amber-500';
  const statusLabel = live?.error ? 'Consulta indisponível' : status ? STATUS_LABEL[status] : 'Consultando…';

  return (
    <div className="border-b border-[var(--chat-border)] last:border-b-0">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 text-sm md:grid-cols-[1.2fr_1fr_1fr_auto] md:px-4">
        <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 flex-none place-items-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><MessageCircle className="size-5" /></span><div className="min-w-0"><p className="truncate font-semibold">{instance.name}</p>{isReady && (live?.phone || live?.pushName) && <p className="truncate text-xs text-muted-foreground">{[live.pushName, live.phone].filter(Boolean).join(' · ')}</p>}<p className="truncate text-xs text-muted-foreground md:hidden">{instance.session_id}</p></div></div>
        <p className="hidden truncate text-xs text-muted-foreground md:block" title={instance.session_id}>{instance.session_id}</p>
        <div className="col-span-1"><span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium', isReady ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : live?.error || isGone || status === 'failed' ? 'bg-destructive/10 text-destructive' : 'bg-amber-500/10 text-amber-800 dark:text-amber-300')}><span className={cn('size-2 flex-none rounded-full', dotTone)} />{statusLabel}</span></div>
        <div className="flex justify-end gap-2"><Button variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>Gerenciar <ChevronDown className={cn('size-3.5', expanded && 'rotate-180')} /></Button></div>
      </div>
      <div className="flex items-center justify-between gap-3 px-3 pb-3 md:px-4">
        <p className="text-xs text-muted-foreground">Mostrar grupos nas conversas</p>
        <button type="button" role="switch" aria-label={`Mostrar grupos de ${instance.name} nas conversas`} aria-checked={showGroups} disabled={savingGroups} onClick={() => void toggleGroups()} className={cn('flex h-6 w-11 shrink-0 items-center rounded-full p-1 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', showGroups ? 'justify-end bg-primary' : 'justify-start bg-muted-foreground/30')}><span className="size-4 rounded-full bg-white shadow-sm" /></button>
      </div>
      {(expanded || showQr) && <div className="space-y-3 border-t border-[var(--chat-border)] bg-[var(--chat-canvas)] p-4">
        {live?.lastError && !isReady && <p className="text-xs text-destructive">{live.lastError}</p>}
      {showQr && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--chat-border)] p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={live!.qr!} alt={`QR code para conectar ${instance.name}`} className="size-44" />
          <p className="text-center text-xs text-muted-foreground">
            Aparelhos conectados → Conectar um aparelho, no celular que vai usar.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {status && !isGone && !isReady && !showQr && status !== 'initializing' && status !== 'authenticating' && (
          <Button size="sm" disabled={busy} onClick={() => void action('start')} className="gap-1.5">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <QrCode className="size-3.5" />}
            Conectar
          </Button>
        )}
        {showQr && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void refresh()} className="gap-1.5">
            <RefreshCcw className="size-3.5" />
            Atualizar QR
          </Button>
        )}
        {isReady && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void action('logout')} className="gap-1.5">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCcw className="size-3.5" />}
            Desconectar
          </Button>
        )}
      </div>

        <div className="flex justify-end"><Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 className="size-3.5" /> Excluir instância</Button></div>
      </div>}
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir “{instance.name}”?</DialogTitle>
            <DialogDescription>
              Apaga a conexão no servidor e some do filtro de contas. As conversas já no CRM não são apagadas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void deleteInstance()}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Integrações: canal WhatsApp Business (não oficial, QR code, via OpenWA) — quantas instâncias quiser. */
export function WhatsAppBusinessPanel({ active = true }: { active?: boolean }) {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const qc = useQueryClient();
  const invalidateInbox = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.accounts });
    void qc.invalidateQueries({ queryKey: ['conversations'] });
  };

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const createInFlight = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connection, setConnection] = useState<{ origin: string | null; hasKey: boolean; configured: boolean; connected?: boolean } | null>(null);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/openwa/instances', { cache: 'no-store' });
      const json = (await res.json()) as { configured: boolean; instances?: Instance[] };
      if (!res.ok) throw new Error('Não foi possível consultar as instâncias.');
      setConfigured(json.configured);
      setInstances(json.instances ?? []);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Falha ao consultar as instâncias.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin && active) {
      void load();
      void fetch('/api/openwa/connection', { cache: 'no-store' }).then(async (res) => { if (res.ok) setConnection(await res.json()); }).catch(() => {});
    } else setLoading(false);
  }, [isAdmin, active, load]);

  async function testConnection() {
    setTesting(true);
    try {
      const res = await fetch('/api/openwa/connection?test=1', { cache: 'no-store' });
      if (!res.ok) throw new Error('Não foi possível testar a conexão.');
      const result = await res.json();
      setConnection(result);
      if (result.connected) toast.success('Gateway OpenWA respondeu corretamente.');
      else toast.error('Não foi possível autenticar ou alcançar o gateway.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Falha no teste.'); }
    finally { setTesting(false); }
  }

  if (!isAdmin) return null;

  async function createInstance() {
    if (!newName.trim() || createInFlight.current) return;
    createInFlight.current = true;
    setCreating(true);
    try {
      setLoadError(null);
      const res = await fetch('/api/openwa/instances', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: newName.trim() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Algo deu errado');
      toast.success('Instância criada. Escaneie o QR assim que aparecer.');
      setNewName('');
      setCreateOpen(false);
      await load();
      invalidateInbox();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Algo deu errado');
    } finally {
      createInFlight.current = false;
      setCreating(false);
    }
  }

  return (
    <section className="mt-3 space-y-4" id="whatsapp-business">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Instâncias OpenWA</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Canal não oficial via WhatsApp Web. Crie e gerencie as conexões por QR Code.
          </p>
        </div>
        {configured && (
          <Button size="sm" onClick={() => setCreateOpen(true)} className="shrink-0 gap-1.5">
            <Plus className="size-3.5" />
            Nova instância
          </Button>
        )}
      </div>

      {loading ? (
        <div className="mt-3 h-20 animate-pulse rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)]" />
      ) : loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4 text-sm"><p className="text-destructive">{loadError}</p><Button variant="outline" onClick={() => void load()}>Tentar novamente</Button></div>
      ) : configured === false ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Ainda não configurado — faltam as variáveis de ambiente do servidor (OPENWA_BASE_URL, OPENWA_API_KEY).
        </p>
      ) : instances.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">Nenhuma instância ainda. Crie a primeira.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--chat-border)]">
          <div className="hidden grid-cols-[1.2fr_1fr_1fr_auto] items-center gap-3 bg-[var(--chat-input)] px-4 py-3 text-xs font-medium text-muted-foreground md:grid"><span>Canal</span><span>Identificador</span><span>Estado</span><span>Ações</span></div>
          {instances.map((instance) => (
            <InstanceCard
              key={instance.session_id}
              instance={instance}
              active={active}
              onGroupsChanged={invalidateInbox}
              onDeleted={() => { setInstances((prev) => prev.filter((i) => i.session_id !== instance.session_id)); invalidateInbox(); }}
            />
          ))}
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-[var(--chat-border)] p-4">
        <div><h3 className="font-semibold">Configuração do OpenWA</h3><p className="mt-1 text-xs text-muted-foreground">URL e chave são definidas nas variáveis do servidor para não expor credenciais no CRM.</p></div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="gateway-url">URL do servidor</Label><Input id="gateway-url" readOnly value={connection?.origin ?? 'Não disponível'} /></div><div className="space-y-1"><Label htmlFor="gateway-key">Secret key</Label><Input id="gateway-key" readOnly value={connection?.hasKey ? '••••••••••••••••' : 'Não configurada'} /></div></div>
        <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" disabled={!connection?.configured || testing} onClick={() => void testConnection()}><RefreshCcw className={cn('size-4', testing && 'animate-spin')} /> Testar conexão</Button>{connection?.connected !== undefined && <span className={cn('text-xs font-medium', connection.connected ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive')}>{connection.connected ? 'Gateway autenticado' : 'Conexão não confirmada'}</span>}</div>
      </section>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova instância do WhatsApp Business</DialogTitle>
            <DialogDescription>Dê um nome pra identificar (ex.: o nome da pessoa ou do número).</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="openwa-instance-name">Nome</Label>
            <Input
              id="openwa-instance-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void createInstance()}
              placeholder="Ex.: Maria - vendas"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={creating || !newName.trim()} onClick={() => void createInstance()} className="gap-1.5">
              {creating && <Loader2 className="size-3.5 animate-spin" />}
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

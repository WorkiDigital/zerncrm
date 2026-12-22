'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, QrCode, RefreshCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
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

function InstanceCard({ instance, onDeleted }: { instance: Instance; onDeleted: () => void }) {
  const [live, setLive] = useState<InstanceLive | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/openwa/instances/${instance.session_id}`, { cache: 'no-store' });
      const json = (await res.json()) as InstanceLive;
      setLive(json);
      return json;
    } catch {
      setLive({ error: 'Falha ao consultar.' });
      return null;
    }
  }, [instance.session_id]);

  useEffect(() => {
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
  }, [refresh]);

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
      if (kind === 'start') toast.success('Pedido um QR novo.');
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

  const status = live?.status ?? 'created';
  const isReady = status === 'ready';
  const isGone = status === 'not_found';
  const showQr = (status === 'qr_ready' || status === 'initializing') && live?.qr;
  const dotTone = isReady ? 'bg-emerald-500' : status === 'failed' || isGone ? 'bg-destructive' : 'bg-amber-500';

  return (
    <div className="space-y-3 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <span
            className={cn(
              'mt-1.5 size-2 shrink-0 rounded-full',
              dotTone,
              (status === 'initializing' || status === 'authenticating') && 'animate-pulse',
            )}
          />
          <div>
            <p className="font-medium">{instance.name}</p>
            <p className="text-xs text-muted-foreground">
              {live ? STATUS_LABEL[status] : 'Carregando…'}
              {isReady && (live?.pushName || live?.phone) ? ` · ${live.pushName ?? ''} ${live.phone ?? ''}`.trim() : ''}
            </p>
            {live?.lastError && !isReady && <p className="text-xs text-destructive">{live.lastError}</p>}
          </div>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 shrink-0 text-destructive hover:text-destructive"
          disabled={busy}
          onClick={() => setConfirmDelete(true)}
          title="Excluir instância"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </div>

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
        {!isReady && !showQr && status !== 'initializing' && status !== 'authenticating' && (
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
export function WhatsAppBusinessPanel() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/openwa/instances', { cache: 'no-store' });
      const json = (await res.json()) as { configured: boolean; instances?: Instance[] };
      setConfigured(json.configured);
      setInstances(json.instances ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void load();
    else setLoading(false);
  }, [isAdmin, load]);

  if (!isAdmin) return null;

  async function createInstance() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Algo deu errado');
    } finally {
      setCreating(false);
    }
  }

  return (
    <section className="mt-8" id="whatsapp-business">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">WhatsApp Business (não oficial)</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Canais extras pelo WhatsApp Web (QR code), ao lado do WhatsApp oficial. Crie quantas instâncias
            precisar — uma por pessoa ou número.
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
      ) : configured === false ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Ainda não configurado — faltam as variáveis de ambiente do servidor (OPENWA_BASE_URL, OPENWA_API_KEY).
        </p>
      ) : instances.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">Nenhuma instância ainda. Crie a primeira.</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {instances.map((instance) => (
            <InstanceCard
              key={instance.session_id}
              instance={instance}
              onDeleted={() => setInstances((prev) => prev.filter((i) => i.session_id !== instance.session_id))}
            />
          ))}
        </div>
      )}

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

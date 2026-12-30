import { Downsampler, fromBase64, toBase64 } from '@/lib/calls/audio';
import { askMicrophone, CAPTURE_WORKLET } from '@/lib/calls/browser-call';
import type { GatewayCallState } from '@/lib/calls/gateway-types';
import { floatToPcm16, PCM_RATE, pcm16ToFloat, voiceLevel } from '@/lib/calls/pcm16';

/**
 * A ligação do WhatsApp não oficial no navegador. Vive fora dos componentes para continuar no ar quando a
 * pessoa troca de conversa ou de página; a tela (`LiveCallPanel`) só lê o estado daqui.
 */
export interface LiveCallView {
  name: string;
  /** Telefone ou outro identificador mostrado sob o nome. */
  contact: string | null;
  picture: string | null;
  /** Chave da cor do avatar sem foto. */
  avatarKey: string;
  /** Volume recente de cada lado, de 0 a 1, para as ondas da tela. */
  myLevel: number;
  theirLevel: number;
  phase: 'starting' | 'ringing' | 'active' | 'ended';
  muted: boolean;
  /** Quando o outro lado atendeu (ms). */
  answeredAt: number | null;
  message: string | null;
}

const SEND_EVERY_MS = 180;
const POLL_EVERY_MS = 1_000;
/** Microfone guardado enquanto a rede atrasa: passou disso, o mais antigo é descartado. */
const MAX_QUEUED_SAMPLES = PCM_RATE * 1.5;
/** Consultas seguidas sem resposta antes de desistir. */
const MAX_FAILURES = 10;

const END_TEXT: Record<string, string> = {
  hangup: 'Ligação encerrada',
  'no-answer': 'Ninguém atendeu',
  'time-limit': 'Fim do tempo da ligação (3 minutos)',
  failed: 'A ligação falhou',
};

class LiveCall {
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private token: string | null = null;
  private queued: Float32Array[] = [];
  private queuedSamples = 0;
  private cursor = 0;
  private playAt = 0;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private tone: OscillatorNode | null = null;
  private failures = 0;
  private closed = false;

  constructor(
    readonly view: LiveCallView,
    private readonly emit: (call: LiveCall, patch: Partial<LiveCallView>) => void,
  ) {}

  /** Chamar dentro do clique: o navegador só libera som e microfone assim. */
  async start(conversationId: string, accountId: string): Promise<void> {
    try {
      this.context = new AudioContext();
      const resumed = this.context.resume();
      // Antes de discar: microfone recusado não faz o telefone de ninguém tocar.
      const stream = await askMicrophone();
      await resumed;
      if (this.closed) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream;
      await this.capture(this.context, stream);

      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/live-call`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accountId }),
      });
      const body = (await res.json().catch(() => null)) as { data?: { token: string }; error?: string } | null;
      if (!res.ok || !body?.data) throw new Error(body?.error || 'Não foi possível ligar.');
      this.token = body.data.token;
      // Desligou enquanto o gateway ainda discava.
      if (this.closed) return this.sendHangup();
      this.ringing(true);
      this.emit(this, { phase: 'ringing' });
      this.schedulePoll();
    } catch (err) {
      this.finish(err instanceof Error ? err.message : 'Não foi possível ligar.');
    }
  }

  hangup(): void {
    if (this.closed) return;
    this.sendHangup();
    this.finish(END_TEXT.hangup);
  }

  private sendHangup(): void {
    if (!this.token) return;
    // keepalive: chega mesmo com a aba fechando.
    void fetch('/api/openwa/live-call', { method: 'DELETE', keepalive: true, headers: { 'x-call-token': this.token } }).catch(() => {});
  }

  private finish(message: string): void {
    if (this.closed) return;
    this.closed = true;
    if (this.sendTimer) clearTimeout(this.sendTimer);
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.ringing(false);
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.emit(this, { phase: 'ended', message });
  }

  private async capture(context: AudioContext, stream: MediaStream): Promise<void> {
    const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'application/javascript' }));
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const node = new AudioWorkletNode(context, 'call-capture', { numberOfOutputs: 1 });
    const resample = new Downsampler(context.sampleRate, PCM_RATE);
    node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const samples = resample.push(event.data);
      if (this.view.phase !== 'active') return;
      this.queued.push(this.view.muted ? new Float32Array(samples.length) : samples);
      this.queuedSamples += samples.length;
      while (this.queuedSamples > MAX_QUEUED_SAMPLES) this.queuedSamples -= this.queued.shift()?.length ?? 0;
    };
    context.createMediaStreamSource(stream).connect(node);
    node.connect(context.destination);
  }

  private schedulePoll(): void {
    this.pollTimer = setTimeout(() => void this.poll(), POLL_EVERY_MS);
  }

  private async poll(): Promise<void> {
    try {
      const res = await fetch('/api/openwa/live-call', { headers: { 'x-call-token': this.token ?? '' } });
      if (this.closed) return;
      if (res.status === 410 || res.status === 403) return this.finish(END_TEXT.hangup);
      if (!res.ok) throw new Error();
      const { data } = (await res.json()) as { data: { call: GatewayCallState } };
      if (this.closed) return;
      this.failures = 0;
      const { status, endReason, error } = data.call;
      if (status === 'ended') {
        return this.finish(END_TEXT[endReason ?? ''] ?? (error ? END_TEXT.failed : 'O outro lado desligou'));
      }
      if (status === 'active' && this.view.phase !== 'active') {
        this.ringing(false);
        this.emit(this, { phase: 'active', answeredAt: Date.now() });
        void this.exchange();
      }
    } catch {
      this.failures += 1;
      if (this.failures >= MAX_FAILURES) {
        this.sendHangup();
        return this.finish('A conexão caiu');
      }
    }
    if (!this.closed) this.schedulePoll();
  }

  /** Uma rodada de conversa: manda o microfone e toca o que o outro lado disse. */
  private async exchange(): Promise<void> {
    if (this.closed) return;
    const started = Date.now();
    const parts = this.queued.splice(0);
    const mic = new Float32Array(this.queuedSamples);
    parts.reduce((at, part) => (mic.set(part, at), at + part.length), 0);
    this.queuedSamples = 0;
    const myLevel = voiceLevel(mic);
    let theirLevel = 0;
    try {
      const res = await fetch('/api/openwa/live-call', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-call-token': this.token ?? '' },
        body: JSON.stringify({ mic: toBase64(floatToPcm16(mic)), cursor: this.cursor }),
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) {
        const { data } = (await res.json()) as { data: { audio: string; cursor: number } };
        this.cursor = data.cursor;
        const heard = pcm16ToFloat(fromBase64(data.audio));
        theirLevel = voiceLevel(heard);
        this.play(heard);
      }
    } catch {
      // Uma rodada perdida é uma falha curta; a próxima segue.
    }
    if (!this.closed) {
      this.emit(this, { myLevel, theirLevel });
      this.sendTimer = setTimeout(() => void this.exchange(), Math.max(0, SEND_EVERY_MS - (Date.now() - started)));
    }
  }

  private play(samples: Float32Array<ArrayBuffer>): void {
    const context = this.context;
    if (!context || context.state === 'closed' || !samples.length) return;
    const buffer = context.createBuffer(1, samples.length, PCM_RATE);
    buffer.copyToChannel(samples, 0);
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    const now = context.currentTime;
    // Folga depois de um buraco, e recomeço se o atraso acumulou demais.
    if (this.playAt < now || this.playAt > now + 1) this.playAt = now + 0.12;
    node.start(this.playAt);
    this.playAt += buffer.duration;
  }

  /** Tom de chamando enquanto o outro celular toca: 425 Hz, 1 s ligado e 4 s desligado. */
  private ringing(on: boolean): void {
    const context = this.context;
    if (!on || !context || context.state === 'closed') {
      this.tone?.stop();
      this.tone = null;
      return;
    }
    const gain = context.createGain();
    gain.gain.value = 0;
    const now = context.currentTime;
    for (let at = 0; at < 70; at += 5) {
      gain.gain.setValueAtTime(0.12, now + at);
      gain.gain.setValueAtTime(0, now + at + 1);
    }
    gain.connect(context.destination);
    this.tone = context.createOscillator();
    this.tone.frequency.value = 425;
    this.tone.connect(gain);
    this.tone.start();
  }
}

let active: LiveCall | null = null;
let snapshot: LiveCallView | null = null;
const listeners = new Set<() => void>();

function publish(next: LiveCallView | null): void {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function update(call: LiveCall, patch: Partial<LiveCallView>): void {
  if (call !== active) return;
  Object.assign(call.view, patch);
  publish({ ...call.view });
}

const onPageHide = () => active?.hangup();

export const liveCall = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot: () => snapshot,
  /** Devolve false quando já existe uma ligação em andamento nesta aba. */
  start(input: {
    conversationId: string;
    accountId: string;
    name: string;
    contact: string | null;
    picture: string | null;
    avatarKey: string;
  }): boolean {
    if (active && active.view.phase !== 'ended') return false;
    const { conversationId, accountId, ...contact } = input;
    active = new LiveCall(
      { ...contact, myLevel: 0, theirLevel: 0, phase: 'starting', muted: false, answeredAt: null, message: null },
      update,
    );
    window.addEventListener('pagehide', onPageHide);
    publish({ ...active.view });
    void active.start(conversationId, accountId);
    return true;
  },
  hangup: () => active?.hangup(),
  toggleMute: () => {
    if (active) update(active, { muted: !active.view.muted });
  },
  dismiss: () => {
    if (active && active.view.phase !== 'ended') return;
    active = null;
    window.removeEventListener('pagehide', onPageHide);
    publish(null);
  },
};

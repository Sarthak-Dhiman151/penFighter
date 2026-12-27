import { PenNet, type PenNetPluginApi } from './penNet';
import type { PluginListenerHandle } from '@capacitor/core';
import type { FlickCommand, GameHUDState, MatchConfig, PenBodySnapshot } from '../types';
import type { DeviceId, LobbyDevice, NetMatchPlan, NetMessage } from './protocol';

/** Events surfaced to the React lobby / match UI. */
export interface LanEvents {
  /** Host-side: the roster of devices in the room changed. */
  lobby: LobbyDevice[];
  /** Client-side: a host appeared on the network. */
  serviceFound: { name: string; host: string; port: number };
  serviceLost: { name: string };
  /** Client-side: socket connected to the host. */
  connected: { host: string };
  /** Match plan: either a fresh match start or a mid-match ownership update. */
  matchStart: NetMatchPlan;
  /** Client-side: an authoritative world snapshot from the host. */
  state: { hud: GameHUDState; pens: PenBodySnapshot[] };
  /** A device dropped. Host gets the id; client ignores the payload. */
  peerLeft: DeviceId;
  /** Client-side: lost connection to the host. */
  disconnected: undefined;
  error: string;
}

type Handler<T> = (payload: T) => void;

class Emitter {
  private handlers = new Map<keyof LanEvents, Handler<never>[]>();

  on<K extends keyof LanEvents>(event: K, handler: Handler<LanEvents[K]>): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(event, list);
    return () => {
      const l = this.handlers.get(event);
      if (l) this.handlers.set(event, l.filter((h) => h !== handler));
    };
  }

  emit<K extends keyof LanEvents>(event: K, payload: LanEvents[K]): void {
    for (const h of this.handlers.get(event) ?? []) {
      (h as Handler<LanEvents[K]>)(payload);
    }
  }
}

function randomRoomCode(): string {
  return Math.random().toString(16).slice(2, 6).toUpperCase();
}

function deviceNameFallback(): string {
  return `Phone-${Math.floor(Math.random() * 900 + 100)}`;
}

/**
 * One object per LAN session, used by both the host and the clients. It owns the
 * native plugin listeners and translates the raw socket messages into
 * `LanEvents`. The engine talks out through its `netOut` hook; inbound flicks,
 * snapshots and rematch requests flow back through the `onFlick` / `onState` /
 * `onRematch` hooks that App wires to the engine.
 */
export class LanSession {
  readonly role: 'host' | 'client';
  readonly displayName: string;
  private emitter = new Emitter();

  // shared
  private myId: DeviceId = 'host';
  private listeners: Promise<PluginListenerHandle>[] = [];

  // host-only
  private config?: MatchConfig;
  private plan: NetMatchPlan | null = null;
  private roomName = '';
  private clients: { id: DeviceId; name: string }[] = [];

  /** Set by the App once the engine exists, so inbound messages reach it. */
  onFlick: ((cmd: FlickCommand) => void) | null = null;
  onState: ((payload: { hud: GameHUDState; pens: PenBodySnapshot[] }) => void) | null = null;
  onRematch: (() => void) | null = null;

  constructor(opts: { role: 'host' | 'client'; displayName?: string; config?: MatchConfig }) {
    this.role = opts.role;
    this.displayName = opts.displayName ?? deviceNameFallback();
    this.config = opts.config;
  }

  get localId(): DeviceId {
    return this.myId;
  }

  /** Advertised NSD room name (host only, after startHost resolves). */
  get serviceName(): string {
    return this.roomName;
  }

  /** Host lobby tuning: how many pens fight (2–8). */
  setPlayerCount(n: number): void {
    if (this.role !== 'host' || !this.config) return;
    this.config = { ...this.config, playerCount: Math.max(2, Math.min(8, n)) };
    if (!this.plan) this.broadcastLobby();
  }

  /** Host lobby tuning: free-for-all vs teams. */
  setPartyFormat(f: 'ffa' | 'teams'): void {
    if (this.role !== 'host' || !this.config) return;
    this.config = { ...this.config, partyFormat: f };
    if (!this.plan) this.broadcastLobby();
  }

  getConfig(): MatchConfig | undefined {
    return this.config ? { ...this.config } : undefined;
  }

  on<K extends keyof LanEvents>(event: K, handler: Handler<LanEvents[K]>): () => void {
    return this.emitter.on(event, handler);
  }

  // ---- outgoing (engine -> transport) ----

  /** Engine -> peer(s). Host broadcasts, client sends to the host. */
  netSend = (msg: NetMessage): void => {
    const payload = JSON.stringify(msg);
    if (this.role === 'host') {
      void PenNet.broadcast({ message: payload });
    } else {
      void PenNet.send({ message: payload });
    }
  };

  // ---- host flow ----

  async startHost(config: MatchConfig): Promise<void> {
    if (this.role !== 'host') return;
    // A LAN party is always all-human: the plan overrides humanCount so every
    // pen belongs to a device (deterministic computePartySpawns does the rest).
    const players = Math.max(2, Math.min(8, config.playerCount));
    this.config = { ...config, mode: 'party', playerCount: players, humanCount: players };
    this.attachCommonListeners();
    try {
      const res = await PenNet.startHost({ serviceName: `PENFIGHT-${randomRoomCode()}` });
      this.roomName = res?.serviceName ?? this.roomName;
      this.broadcastLobby();
    } catch (e) {
      this.emitter.emit('error', `Could not start host: ${(e as Error).message}`);
    }
  }

  /** Build and broadcast the match plan, then let the host start its own engine. */
  startMatch(): NetMatchPlan | null {
    if (!this.config) return null;
    const plan = this.computePlan();
    this.plan = plan;
    this.emitter.emit('matchStart', plan); // host builds its own engine first
    this.netSend({ t: 'start', plan });
    return plan;
  }

  private computePlan(): NetMatchPlan {
    const config = this.config!;
    const penCount = Math.max(2, Math.min(8, config.playerCount));
    const deviceIds: DeviceId[] = ['host', ...this.clients.map((c) => c.id)];
    const owners: Record<string, DeviceId> = {};
    for (let i = 0; i < penCount; i++) {
      owners[`p${i + 1}`] = deviceIds[i % deviceIds.length];
    }
    return { config: { ...config, playerCount: penCount, humanCount: penCount }, owners };
  }

  private buildLobby(): LobbyDevice[] {
    const plan = this.computePlan();
    const nameById: Record<string, string> = {
      host: this.displayName,
      ...Object.fromEntries(this.clients.map((c) => [c.id, c.name])),
    };
    const pensByDevice: Record<string, string[]> = {};
    for (const [penId, dev] of Object.entries(plan.owners)) {
      (pensByDevice[dev] ??= []).push(penId);
    }
    const ids: DeviceId[] = ['host', ...this.clients.map((c) => c.id)];
    return ids.map((id) => ({ id, name: nameById[id] ?? id, pens: pensByDevice[id] ?? [] }));
  }

  private broadcastLobby(): void {
    const devices = this.buildLobby();
    this.netSend({ t: 'lobby', devices });
    this.emitter.emit('lobby', devices);
  }

  // ---- client flow ----

  async discover(): Promise<void> {
    if (this.role !== 'client') return;
    this.attachCommonListeners();
    try {
      await PenNet.startDiscovery({});
    } catch (e) {
      this.emitter.emit('error', `Discovery failed: ${(e as Error).message}`);
    }
  }

  async connect(svc: { name: string; host: string; port: number }): Promise<void> {
    if (this.role !== 'client') return;
    try {
      await PenNet.connect({ host: svc.host, port: svc.port });
    } catch (e) {
      this.emitter.emit('error', `Connect failed: ${(e as Error).message}`);
    }
  }

  sendFlick(cmd: FlickCommand): void {
    this.netSend({ t: 'flick', cmd });
  }

  // ---- lifecycle ----

  async stop(): Promise<void> {
    if (this.role === 'client' && this.myId !== 'host') {
      try {
        await PenNet.send({ message: JSON.stringify({ t: 'bye' }) });
      } catch {
        /* socket may already be gone */
      }
    }
    for (const l of this.listeners) {
      try {
        (await l).remove();
      } catch {
        /* best effort */
      }
    }
    this.listeners = [];
    try {
      if (this.role === 'host') {
        await PenNet.stopHost();
      } else {
        await PenNet.stopClient();
        await PenNet.stopDiscovery();
      }
    } catch {
      /* best effort */
    }
  }

  // ---- native wiring ----

  private track(handle: Promise<PluginListenerHandle>): void {
    this.listeners.push(handle);
  }

  private attachCommonListeners(): void {
    this.track(
      PenNet.addListener('nsdError', (d: any) =>
        this.emitter.emit('error', `Network error (${d?.phase ?? '?'})`)
      )
    );

    if (this.role === 'host') {
      this.track(
        PenNet.addListener('clientMessage', (d: any) => this.onHostMessage(d?.clientId, d?.message))
      );
      this.track(
        PenNet.addListener('clientDisconnected', (d: any) => this.onHostDisconnect(d?.clientId))
      );
    } else {
      this.track(PenNet.addListener('serviceFound', (d: any) => this.emitter.emit('serviceFound', d)));
      this.track(PenNet.addListener('serviceLost', (d: any) => this.emitter.emit('serviceLost', d)));
      this.track(PenNet.addListener('connected', (d: any) => this.onClientConnected(d)));
      this.track(PenNet.addListener('message', (d: any) => this.onClientMessage(d?.message)));
      this.track(PenNet.addListener('disconnected', () => this.emitter.emit('disconnected', undefined)));
    }
  }

  private onClientConnected(d: any): void {
    this.emitter.emit('connected', { host: d?.host ?? '' });
    // Identify ourselves so the host can hand out a stable device id.
    this.netSend({ t: 'hello', name: this.displayName });
  }

  private parse(raw: string | undefined): NetMessage | null {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as NetMessage;
    } catch {
      return null;
    }
  }

  private onClientMessage(raw: string | undefined): void {
    const msg = this.parse(raw);
    if (!msg) return;
    switch (msg.t) {
      case 'welcome':
        this.myId = msg.you;
        break;
      case 'lobby':
        this.emitter.emit('lobby', msg.devices);
        break;
      case 'start':
        this.emitter.emit('matchStart', msg.plan);
        break;
      case 'state':
        this.onState?.({ hud: msg.hud, pens: msg.pens });
        break;
      case 'peerLeft':
        this.emitter.emit('peerLeft', msg.deviceId);
        break;
      case 'flick':
        // Host echo: local juice for remote flicks (turn state arrives via snapshots).
        this.onFlick?.(msg.cmd);
        break;
    }
  }

  private onHostMessage(clientId: string | undefined, raw: string | undefined): void {
    if (!clientId) return;
    const msg = this.parse(raw);
    if (!msg) return;
    if (msg.t === 'hello') {
      const known = this.clients.find((c) => c.id === clientId);
      if (known) {
        known.name = msg.name;
      } else {
        this.clients.push({ id: clientId, name: msg.name });
      }
      // Unicast the id assignment — a broadcast would clobber other clients' ids.
      void PenNet.sendToClient({
        clientId,
        message: JSON.stringify({ t: 'welcome', you: clientId } satisfies NetMessage),
      });
      this.broadcastLobby();
    } else if (msg.t === 'flick') {
      this.onFlick?.(msg.cmd);
    } else if (msg.t === 'rematch') {
      this.onRematch?.();
    } else if (msg.t === 'bye') {
      this.onHostDisconnect(clientId);
    }
  }

  private onHostDisconnect(clientId: string | undefined): void {
    if (!clientId) return;
    const idx = this.clients.findIndex((c) => c.id === clientId);
    if (idx >= 0) {
      this.clients.splice(idx, 1);
    } else {
      return;
    }

    // Mid-match: hand the departed device's pens back to the host so turns do
    // not stall, then push the updated plan to everyone (including locally).
    if (this.plan) {
      let changed = false;
      for (const [penId, owner] of Object.entries(this.plan.owners)) {
        if (owner === clientId) {
          this.plan.owners[penId] = 'host';
          changed = true;
        }
      }
      if (changed) {
        const plan = { ...this.plan, owners: { ...this.plan.owners } };
        this.plan = plan;
        this.emitter.emit('matchStart', plan); // host App treats as plan update
        this.netSend({ t: 'start', plan });
      }
    }
    this.netSend({ t: 'peerLeft', deviceId: clientId });
    this.broadcastLobby();
  }
}

export type { PenNetPluginApi };

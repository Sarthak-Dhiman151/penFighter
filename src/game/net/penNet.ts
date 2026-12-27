import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Thin wrapper over the native `PenNet` plugin (see
 * android/app/.../net/PenNetPlugin.java). The plugin runs an NSD + TCP transport
 * for LAN matches: the host opens a server socket and advertises it on the local
 * network; clients discover it via mDNS and connect a raw socket. Messages are
 * newline-delimited JSON strings, so we hand the plugin already-stringified
 * `NetMessage` payloads and parse them back on receipt.
 *
 * On web (GitHub Pages) the plugin is unavailable; we never call it there because
 * the LAN entry point is gated to Android only.
 */
export interface PenNetPluginApi {
  startHost(opts: { port?: number; serviceName: string }): Promise<{
    port: number;
    serviceName: string;
    alreadyRunning?: boolean;
  }>;
  stopHost(): Promise<void>;
  broadcast(opts: { message: string }): Promise<void>;
  sendToClient(opts: { clientId: string; message: string }): Promise<void>;
  startDiscovery(opts: { serviceName?: string }): Promise<void>;
  stopDiscovery(): Promise<void>;
  connect(opts: { host: string; port: number }): Promise<{
    host: string;
    port: number;
    error?: string;
  }>;
  send(opts: { message: string }): Promise<void>;
  stopClient(): Promise<void>;
  addListener(
    eventName: string,
    listener: (data: any) => void
  ): Promise<PluginListenerHandle>;
}

export const PenNet = registerPlugin<PenNetPluginApi>('PenNet');

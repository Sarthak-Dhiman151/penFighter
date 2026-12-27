import type {
  FlickCommand,
  GameHUDState,
  MatchConfig,
  PenBodySnapshot,
} from '../types';

/** A device participating in a LAN match. 'host' is the phone running the sim. */
export type DeviceId = string;

/**
 * The match plan distributed by the host when a match begins. `owners` maps each
 * fighter id to the device that controls it ('host', 'c1', ...). Each device
 * learns its own id from the `welcome` handshake, so `localDeviceId` is not part
 * of the wire plan — every device supplies its own.
 */
export interface NetMatchPlan {
  config: MatchConfig;
  owners: Record<string, DeviceId>;
}

/** Every message exchanged over the TCP socket (newline-delimited JSON). */
export type NetMessage =
  | { t: 'hello'; name: string }
  | { t: 'welcome'; you: DeviceId }
  | { t: 'lobby'; devices: LobbyDevice[] }
  | { t: 'flick'; cmd: FlickCommand }
  | { t: 'emote'; from: DeviceId; text: string }
  | { t: 'start'; plan: NetMatchPlan }
  | { t: 'state'; hud: GameHUDState; pens: PenBodySnapshot[] }
  | { t: 'rematch' }
  | { t: 'peerLeft'; deviceId: DeviceId }
  | { t: 'bye' };

export interface LobbyDevice {
  id: DeviceId;
  name: string;
  /** fighter ids this device owns */
  pens: string[];
}

export const NET_SERVICE_TYPE = '_penfighter._tcp.';

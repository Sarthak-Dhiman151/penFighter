import { Radio, Shield, Swords, Users, Wifi, X } from 'lucide-react';
import type { LobbyDevice } from '../game/net/protocol';

export interface LanServiceInfo {
  name: string;
  host: string;
  port: number;
}

interface LanLobbyProps {
  phase: 'chooser' | 'hosting' | 'joining' | 'lobby';
  isNative: boolean;
  roomName: string;
  devices: LobbyDevice[];
  services: LanServiceInfo[];
  playerCount: number;
  partyFormat: 'ffa' | 'teams';
  error: string | null;
  connected: boolean;
  onStartMatch: () => void;
  onLeave: () => void;
  onHost: () => void;
  onJoin: () => void;
  onJoinService: (svc: LanServiceInfo) => void;
  onChangePlayerCount: (n: number) => void;
  onChangePartyFormat: (f: 'ffa' | 'teams') => void;
}

export function LanLobby(props: LanLobbyProps) {
  const {
    phase,
    isNative,
    roomName,
    devices,
    services,
    playerCount,
    partyFormat,
    error,
    connected,
    onStartMatch,
    onLeave,
    onHost,
    onJoin,
    onJoinService,
    onChangePlayerCount,
    onChangePartyFormat,
  } = props;

  const isHost = phase === 'hosting';

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex flex-col justify-end bg-[#142242]/30 px-3 pb-2 sm:justify-center sm:px-7">
      <div className="brutal-panel relative mx-auto w-full max-w-[420px] p-4 sm:p-5">
        <div className="paper-tape pointer-events-none absolute -top-2.5 left-1/2 h-5 w-28 -translate-x-1/2 rotate-1" />

        {/* Header */}
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <div className="font-mono-tech text-[11px] font-bold tracking-[0.16em] text-[#d4261a]">
              LOCAL WIFI //{' '}
              {phase === 'chooser'
                ? 'SAME-WIFI MATCH'
                : isHost
                  ? 'HOST A MATCH'
                  : connected
                    ? 'CONNECTED'
                    : 'FIND MATCHES'}
            </div>
            <h2 className="mt-0.5 text-2xl font-black tracking-tight text-[#142242]">
              LAN PARTY
            </h2>
          </div>
          <button
            onClick={onLeave}
            className="brutal-btn flex h-9 w-9 cursor-pointer items-center justify-center bg-[#f6f0e2] text-[#142242] transition hover:bg-[#d4261a] hover:text-[#f6f0e2]"
            title="Leave"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isNative && (
          <div className="brutal-slab mb-3 px-3 py-2 text-xs font-bold text-[#142242]">
            Nearby-device discovery needs the installed Android app — open PEN FIGHT
            on two phones on the same WiFi.
          </div>
        )}

        {/* CHOOSER: host or join */}
        {phase === 'chooser' && (
          <div className="space-y-2.5">
            <button
              onClick={onHost}
              className="brutal-btn flex w-full cursor-pointer items-center justify-between gap-2 bg-[#d4261a] px-4 py-3 text-sm font-black tracking-widest text-[#f6f0e2] transition hover:bg-[#142242]"
            >
              <span>HOST A ROOM</span>
              <Wifi className="h-4 w-4" />
            </button>
            <button
              onClick={onJoin}
              className="brutal-btn flex w-full cursor-pointer items-center justify-between gap-2 bg-[#f6f0e2] px-4 py-3 text-sm font-black tracking-widest text-[#142242] transition hover:bg-[#142242] hover:text-[#f6f0e2]"
            >
              <span>FIND ROOMS</span>
              <Radio className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="brutal-slab mb-3 border-l-4 border-[#d4261a] px-3 py-2 text-xs font-bold text-[#d4261a]">
            {error}
          </div>
        )}

        {/* HOST: room code + roster + start */}
        {isHost && (
          <>
            <div className="brutal-slab mb-3 flex items-center gap-2 px-3 py-2">
              <Radio className="h-4 w-4 shrink-0 animate-pulse text-[#d4261a]" />
              <span className="font-mono-tech truncate text-xs font-bold tracking-wider text-[#142242]">
                ROOM {roomName || 'STARTING…'} · SAME WiFi TO JOIN
              </span>
            </div>

            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[11px] font-bold tracking-[0.14em] text-[#142242]">
                PENS IN FIGHT
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onChangePlayerCount(playerCount - 1)}
                  className="brutal-btn h-8 w-8 cursor-pointer bg-[#f6f0e2] text-sm font-black text-[#142242] transition hover:bg-[#142242] hover:text-[#f6f0e2]"
                >
                  −
                </button>
                <span className="brutal-slab w-10 px-2 py-1 text-center text-sm font-black text-[#142242]">
                  {playerCount}
                </span>
                <button
                  onClick={() => onChangePlayerCount(playerCount + 1)}
                  className="brutal-btn h-8 w-8 cursor-pointer bg-[#f6f0e2] text-sm font-black text-[#142242] transition hover:bg-[#142242] hover:text-[#f6f0e2]"
                >
                  +
                </button>
              </div>
            </div>

            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[11px] font-bold tracking-[0.14em] text-[#142242]">
                FORMAT
              </span>
              <div className="flex gap-1.5">
                {(['ffa', 'teams'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => onChangePartyFormat(f)}
                    className={`brutal-btn cursor-pointer px-3 py-1.5 text-xs font-black tracking-wide transition ${
                      partyFormat === f
                        ? 'bg-[#142242] text-[#f6f0e2]'
                        : 'bg-[#f6f0e2] text-[#142242] hover:bg-[#142242] hover:text-[#f6f0e2]'
                    }`}
                  >
                    {f === 'ffa' ? 'FREE-FOR-ALL' : 'TEAMS'}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-mono-tech text-[11px] font-bold tracking-[0.14em] text-[#142242]">
                <Users className="h-3.5 w-3.5" /> PLAYERS {devices.length}
              </div>
              {devices.map((d) => (
                <div
                  key={d.id}
                  className="brutal-slab flex items-center justify-between px-3 py-1.5"
                >
                  <span className="truncate text-sm font-bold text-[#142242]">
                    {d.id === 'host' ? `${d.name} (YOU)` : d.name}
                  </span>
                  <span className="font-mono-tech shrink-0 text-[11px] font-bold tracking-wider text-[#d4261a]">
                    {d.pens.length} PEN{d.pens.length === 1 ? '' : 'S'}
                  </span>
                </div>
              ))}
              {devices.length < 2 && (
                <div className="px-3 py-1 text-xs font-bold italic text-[#142242]/60">
                  Waiting for players… pens are shared out automatically when they join.
                </div>
              )}
            </div>

            <button
              onClick={onStartMatch}
              className="brutal-btn flex w-full cursor-pointer items-center justify-center gap-2 bg-[#d4261a] px-4 py-3 text-sm font-black tracking-widest text-[#f6f0e2] transition hover:bg-[#142242]"
            >
              <Swords className="h-4 w-4" />
              START MATCH
            </button>
          </>
        )}

        {/* CLIENT: scan list */}
        {phase === 'joining' && (
          <>
            <div className="brutal-slab mb-3 flex items-center gap-2 px-3 py-2">
              <Radio className="h-4 w-4 shrink-0 animate-pulse text-[#d4261a]" />
              <span className="font-mono-tech text-xs font-bold tracking-wider text-[#142242]">
                SCANNING WiFi FOR ROOMS…
              </span>
            </div>
            <div className="mb-3 space-y-1.5">
              {services.map((s, i) => (
                <button
                  key={`${s.host}:${s.port}:${i}`}
                  onClick={() => onJoinService(s)}
                  className="brutal-slab brutal-btn flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left transition hover:bg-[#142242] hover:text-[#f6f0e2]"
                >
                  <span className="truncate text-sm font-bold">{s.name}</span>
                  <span className="font-mono-tech shrink-0 text-[11px] font-bold tracking-wider text-[#d4261a]">
                    JOIN →
                  </span>
                </button>
              ))}
              {services.length === 0 && (
                <div className="px-3 py-1 text-xs font-bold italic text-[#142242]/60">
                  No rooms yet. Ask a friend to open PEN FIGHT → LAN PARTY → HOST on the
                  same WiFi.
                </div>
              )}
            </div>
          </>
        )}

        {/* CLIENT: connected, waiting for host */}
        {phase === 'lobby' && (
          <>
            <div className="brutal-slab mb-3 flex items-center gap-2 px-3 py-2">
              <Shield className="h-4 w-4 shrink-0 text-[#d4261a]" />
              <span className="font-mono-tech truncate text-xs font-bold tracking-wider text-[#142242]">
                IN ROOM — WAITING FOR HOST TO START
              </span>
            </div>
            <div className="mb-3 space-y-1.5">
              {devices.map((d) => (
                <div
                  key={d.id}
                  className="brutal-slab flex items-center justify-between px-3 py-1.5"
                >
                  <span className="truncate text-sm font-bold text-[#142242]">
                    {d.name}
                  </span>
                  <span className="font-mono-tech shrink-0 text-[11px] font-bold tracking-wider text-[#d4261a]">
                    {d.pens.length} PEN{d.pens.length === 1 ? '' : 'S'}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

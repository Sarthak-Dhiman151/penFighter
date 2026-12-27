import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowRight,
  ArrowUpFromLine,
  Camera,
  Crosshair,
  HelpCircle,
  Home,
  Menu,
  MessageSquare,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PenFightEngine } from './game/engine';
import { PEN_MAP, QUICK_EMOTES } from './game/pensData';
import { GameHUDState, GameMode, PenBarrelStyle } from './game/types';
import { HomeScreen } from './components/HomeScreen';
import { PenSetupOverlay } from './components/PenSetupOverlay';
import { ControlsHelpModal } from './components/ControlsHelpModal';
import { LanLobby, type LanServiceInfo } from './components/LanLobby';
import { LanSession } from './game/net/link';
import type { LobbyDevice } from './game/net/protocol';

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PenFightEngine | null>(null);

  const [hud, setHud] = useState<GameHUDState | null>(null);
  const [setupSlot, setSetupSlot] = useState<'p1' | 'p2' | 'ai'>('p1');
  const [p1PenId, setP1PenId] = useState<PenBarrelStyle>('trimax_gold');
  const [p2PenId, setP2PenId] = useState<PenBarrelStyle>('sello_gripper');
  const [aiPenId, setAiPenId] = useState<PenBarrelStyle>('paker_vector');
  const [showHelp, setShowHelp] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  // Local WiFi multiplayer (LAN party) UI state
  const [lanPhase, setLanPhase] = useState<
    'closed' | 'chooser' | 'hosting' | 'joining' | 'lobby'
  >('closed');
  const [lanDevices, setLanDevices] = useState<LobbyDevice[]>([]);
  const [lanServices, setLanServices] = useState<LanServiceInfo[]>([]);
  const [lanRoom, setLanRoom] = useState('');
  const [lanError, setLanError] = useState<string | null>(null);
  const [lanConnected, setLanConnected] = useState(false);
  const [lanPlayerCount, setLanPlayerCount] = useState(4);
  const [lanFormat, setLanFormat] = useState<'ffa' | 'teams'>('ffa');
  const [netRole, setNetRole] = useState<'host' | 'client' | null>(null);
  const hudRef = useRef<GameHUDState | null>(null);
  const sessionRef = useRef<LanSession | null>(null);
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new PenFightEngine(el, (nextHud) => {
      hudRef.current = nextHud;
      setHud(nextHud);
      setP1PenId(nextHud.p1PenId);
      setP2PenId(nextHud.p2PenId);
      setAiPenId(nextHud.aiPenId);
      if (nextHud.screen !== 'playing') {
        setShowMobileMenu(false);
        setShowEmotes(false);
      }
    });
    engineRef.current = engine;

    return () => {
      void sessionRef.current?.stop();
      sessionRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const selectMode = useCallback((mode: GameMode) => {
    const engine = engineRef.current;
    if (!engine) return;
    setSetupSlot('p1');
    engine.openSetup(mode);
  }, []);

  const handleQuickPlay = useCallback(() => {
    engineRef.current?.quickPlay();
  }, []);

  const handleOpenArmory = useCallback(() => {
    setSetupSlot('p1');
    engineRef.current?.openArmory();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleOpenHelp = useCallback(() => {
    setShowHelp(true);
  }, []);

  const handleMenuFocus = useCallback((idx: number) => {
    engineRef.current?.setMenuFocus(idx);
  }, []);

  // ---------------------------------------------------------------------------
  // Local WiFi multiplayer (LAN party) — host advertises, clients discover.
  // ---------------------------------------------------------------------------
  const leaveLan = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) void session.stop();
    engineRef.current?.netLeave();
    if (hudRef.current?.screen === 'playing') engineRef.current?.goToMenu();
    setLanPhase('closed');
    setLanDevices([]);
    setLanServices([]);
    setLanRoom('');
    setLanError(null);
    setLanConnected(false);
    setNetRole(null);
  }, []);

  const attachSession = useCallback((session: LanSession) => {
    sessionRef.current = session;
    engineRef.current!.netOut = session.netSend;

    session.on('lobby', (devices) => setLanDevices(devices));
    session.on('error', (msg) => setLanError(msg));
    session.on('serviceFound', (svc) =>
      setLanServices((prev) =>
        prev.some((s) => s.host === svc.host && s.port === svc.port) ? prev : [...prev, svc]
      )
    );
    session.on('serviceLost', (svc) =>
      setLanServices((prev) => prev.filter((s) => s.name !== svc.name))
    );
    session.on('connected', () => {
      setLanConnected(true);
      setLanPhase('lobby');
    });
    session.on('disconnected', () => {
      setLanError('Connection to the host was lost.');
      leaveLan();
    });
    session.on('peerLeft', () => setLanError('A player left the match.'));

    // Engine-bound hooks
    session.onFlick = (cmd) => {
      if (session.role === 'host') {
        engineRef.current?.netApplyRemoteFlick(cmd);
      } else {
        engineRef.current?.netEchoFlick(cmd);
      }
    };
    session.onState = (s) => engineRef.current?.netIngestState(s.pens, s.hud);
    session.onRematch = () => engineRef.current?.netApplyRematch();

    session.on('matchStart', (plan) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (hudRef.current?.screen === 'playing') {
        // Re-broadcast with reshuffled owners (a peer left mid-match).
        engine.netUpdatePlan(plan);
      } else {
        setNetRole(session.role);
        setLanPhase('closed');
        setLanError(null);
        engine.netStartMatch(plan, session.localId, session.role);
      }
    });
  }, [leaveLan]);

  /** Home menu entry: pick host vs join before touching the network. */
  const hostLanChooser = useCallback(() => {
    setLanError(null);
    setLanPhase('chooser');
  }, []);

  const hostLan = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setLanError(null);
    setLanDevices([]);
    setLanServices([]);
    setLanConnected(false);
    const config = engine.getConfig();
    setLanPlayerCount(config.playerCount);
    setLanFormat(config.partyFormat);
    setLanPhase('hosting');
    const session = new LanSession({ role: 'host', config });
    attachSession(session);
    void session.startHost(config).then(() => setLanRoom(session.serviceName));
  }, [attachSession]);

  const joinLan = useCallback(() => {
    setLanError(null);
    setLanDevices([]);
    setLanServices([]);
    setLanConnected(false);
    setLanPhase('joining');
    const session = new LanSession({ role: 'client' });
    attachSession(session);
    void session.discover();
  }, [attachSession]);

  const startLanMatch = useCallback(() => {
    sessionRef.current?.startMatch();
  }, []);

  const joinLanService = useCallback((svc: LanServiceInfo) => {
    void sessionRef.current?.connect(svc);
  }, []);

  const changeLanPlayerCount = useCallback((n: number) => {
    setLanPlayerCount(n);
    sessionRef.current?.setPlayerCount(n);
  }, []);

  const changeLanFormat = useCallback((f: 'ffa' | 'teams') => {
    setLanFormat(f);
    sessionRef.current?.setPartyFormat(f);
  }, []);

  /** MAIN MENU exits also tear down an active LAN session. */
  const handleGoToMenu = useCallback(() => {
    if (netRole) {
      leaveLan();
    } else {
      engineRef.current?.goToMenu();
    }
  }, [netRole, leaveLan]);

  const handleSetPartyPen = (index: number, penId: PenBarrelStyle) => {
    if (!hud) return;
    const partyPens = [...hud.partyPens];
    partyPens[index] = penId;
    engineRef.current?.updateConfig({ partyPens });
    engineRef.current?.setShowcasePen(penId, 'p1');
  };

  const handleSlotChange = (slot: 'p1' | 'p2' | 'ai') => {
    setSetupSlot(slot);
    const pen = slot === 'p1' ? p1PenId : slot === 'p2' ? p2PenId : aiPenId;
    engineRef.current?.setShowcasePen(pen, slot === 'p2' ? 'p2' : 'p1');
  };

  const handleSelectPen = (penId: PenBarrelStyle) => {
    const engine = engineRef.current;
    if (!engine || !hud) return;
    const isArmory = hud.screen === 'armory';
    const slot = isArmory ? 'p1' : setupSlot;

    if (slot === 'p1') {
      setP1PenId(penId);
      engine.updateConfig({ p1PenId: penId });
      engine.setShowcasePen(penId, 'p1');
    } else if (slot === 'p2') {
      setP2PenId(penId);
      engine.updateConfig({ p2PenId: penId });
      engine.setShowcasePen(penId, 'p2');
    } else {
      setAiPenId(penId);
      engine.updateConfig({ aiPenId: penId });
      engine.setShowcasePen(penId, 'p2');
    }
  };

  const isParty = hud?.mode === 'party';
  const isPartyFFA = Boolean(isParty && hud?.partyFormat === 'ffa');
  const partyScoreList =
    hud && isParty
      ? hud.fighters
          .map((f) => ({ ...f, score: hud.partyScores[f.id] ?? 0 }))
          .sort((a, b) => b.score - a.score)
      : [];

  const teamA = hud?.fighters.filter((f) => f.team === 'teamA') ?? [];
  const teamB = hud?.fighters.filter((f) => f.team === 'teamB') ?? [];

  const getTurnLabel = (): { text: string; shortText: string; sub?: string; accent: string; pulse: boolean } => {
    if (!hud) return { text: '', shortText: '', accent: '#111110', pulse: false };
    if (hud.turnPhase === 'simulating') {
      return { text: 'IN MOTION', shortText: 'LIVE', accent: '#e63218', pulse: true };
    }
    if (hud.turnPhase === 'awaiting_net') {
      return { text: 'SYNCING // HOST', shortText: 'SYNC', accent: '#e63218', pulse: true };
    }
    if (hud.turnPhase === 'ai_thinking') {
      const f = hud.fighters.find((x) => x.id === hud.activeFighterId);
      return {
        text: `${f?.shortLabel ?? 'AI'} // CALCULATING`,
        shortText: `${f?.shortLabel ?? 'AI'} AIM`,
        accent: '#e63218',
        pulse: true,
      };
    }
    if (hud.turnPhase === 'aiming') {
      const f = hud.fighters.find((x) => x.id === hud.activeFighterId);
      if (f) {
        const spec = PEN_MAP[f.penId];
        return {
          text: `${f.shortLabel} // ${spec.name.toUpperCase()}`,
          shortText: `${f.shortLabel} TURN`,
          sub: `${spec.gramsDisplay.toFixed(1)}G`,
          accent: f.color,
          pulse: false,
        };
      }
    }
    return {
      text: isParty
        ? `PARTY · ${hud.fighters.filter((f) => f.alive).length} ALIVE`
        : `ROUND 0${hud.roundNumber}`,
      shortText: isParty
        ? `${hud.fighters.filter((f) => f.alive).length} ALIVE`
        : `R0${hud.roundNumber}`,
      accent: '#111110',
      pulse: false,
    };
  };

  const turnBadge = getTurnLabel();
  const filledSegments = hud?.aim.active ? Math.round((hud.aim.powerPct / 100) * 12) : 0;

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Full-Viewport 3D Live Classroom & Desk Canvas */}
      <div ref={mountRef} className="h-full w-full" />

      {/* =================================================================== */}
      {/* 1. PROFESSIONAL BRUTALIST GAME HOMESCREEN                           */}
      {/* =================================================================== */}
      {hud?.screen === 'menu' && (
        <HomeScreen
          muted={hud.muted}
          demoMatchLabel={hud.demoMatchLabel}
          equippedPenId={p1PenId}
          career={hud.career}
          modalOpen={showHelp}
          onQuickPlay={handleQuickPlay}
          onSelectMode={selectMode}
          onLanParty={hostLanChooser}
          onOpenArmory={handleOpenArmory}
          onToggleMute={handleToggleMute}
          onOpenHelp={handleOpenHelp}
          onFocusIndex={handleMenuFocus}
        />
      )}

      {/* =================================================================== */}
      {/* 2. PEN ARMORY & MATCH SETUP                                         */}
      {/* =================================================================== */}
      {(hud?.screen === 'setup' || hud?.screen === 'armory') && (
        <PenSetupOverlay
          armoryMode={hud.screen === 'armory'}
          mode={hud.mode}
          arenaId={hud.arenaId}
          surfaceId={hud.surfaceId}
          onChangeSurface={(surfaceId) => engineRef.current?.updateConfig({ surfaceId })}
          playerCount={hud.playerCount}
          humanCount={hud.humanCount}
          partyFormat={hud.partyFormat}
          tableScale={hud.tableScale}
          partyPens={hud.partyPens}
          onChangePlayerCount={(n) => engineRef.current?.updateConfig({ playerCount: n })}
          onChangeHumanCount={(n) => engineRef.current?.updateConfig({ humanCount: n })}
          onChangePartyFormat={(f) => engineRef.current?.updateConfig({ partyFormat: f })}
          onChangeTableScale={(sc) => engineRef.current?.updateConfig({ tableScale: sc })}
          onSetPartyPen={handleSetPartyPen}
          difficulty={hud.difficulty}
          p1PenId={p1PenId}
          p2PenId={p2PenId}
          aiPenId={aiPenId}
          activeSlot={setupSlot}
          onChangeSlot={handleSlotChange}
          onSelectPen={handleSelectPen}
          onChangeArena={(arenaId) => engineRef.current?.updateConfig({ arenaId })}
          onChangeDifficulty={(difficulty) => engineRef.current?.updateConfig({ difficulty })}
          onBack={() => engineRef.current?.goToMenu()}
          onStart={() => {
            if (hud.screen === 'armory') {
              engineRef.current?.quickPlay();
            } else {
              engineRef.current?.startMatch();
            }
          }}
        />
      )}

      {/* =================================================================== */}
      {/* 2b. LOCAL WIFI (LAN) PARTY LOBBY                                    */}
      {/* =================================================================== */}
      {lanPhase !== 'closed' && hud?.screen !== 'playing' && (
        <LanLobby
          phase={lanPhase}
          isNative={isNative}
          roomName={lanRoom}
          devices={lanDevices}
          services={lanServices}
          playerCount={lanPlayerCount}
          partyFormat={lanFormat}
          error={lanError}
          connected={lanConnected}
          onStartMatch={startLanMatch}
          onLeave={leaveLan}
          onHost={hostLan}
          onJoin={joinLan}
          onJoinService={joinLanService}
          onChangePlayerCount={changeLanPlayerCount}
          onChangePartyFormat={changeLanFormat}
        />
      )}

      {/* =================================================================== */}
      {/* 3. IN-GAME MINIMALIST BRUTALIST HUD (Safe-Area & Portrait Ready)    */}
      {/* =================================================================== */}
      {hud?.screen === 'playing' && (
        <div className="safe-inset-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-between sm:p-4">
          {/* Top Edge Bar: 3-column layout prevents overlap on 320px–390px phones */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-2">
            {/* Team A Block */}
            {!isPartyFFA ? (
              <div className="brutal-slab w-fit max-w-full px-2 py-1.5 sm:min-w-[118px] sm:px-3 sm:py-2">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                  {teamA.map((f) => (
                    <div
                      key={f.id}
                      className={`font-mono-tech flex items-center gap-1 text-[10px] font-bold transition sm:gap-1.5 sm:text-[11px] ${
                        f.alive ? 'opacity-100' : 'line-through opacity-30'
                      }`}
                    >
                      <span className="h-2 w-2 shrink-0 sm:h-2.5 sm:w-2.5" style={{ backgroundColor: f.color }} />
                      <span>{f.shortLabel}</span>
                      {f.teetering && f.alive && (
                        <span className="animate-pulse bg-[#e63218] px-1 text-[8px] font-bold text-[#f4f1ea] sm:text-[9px]">
                          EDGE
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex items-center gap-1 sm:mt-1.5">
                  {Array.from({ length: hud.roundsToWin }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-4 border border-[#111110] sm:w-6 ${
                        i < hud.scoreA ? 'bg-[#1646d8]' : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div />
            )}

            {/* Center Turn Strip */}
            <div className="flex items-stretch justify-self-center border-2 border-[#111110] bg-[#111110] text-[#f4f1ea] shadow-[3px_3px_0_rgba(17,17,16,0.5)]">
              <span
                className={`w-1.5 sm:w-2 ${turnBadge.pulse ? 'animate-pulse' : ''}`}
                style={{ backgroundColor: turnBadge.accent }}
              />
              <div className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3.5">
                <span className="font-display text-base leading-none font-extrabold tracking-wide sm:hidden">
                  {turnBadge.shortText}
                </span>
                <span className="font-display hidden text-lg leading-none font-extrabold tracking-wide sm:inline md:text-xl">
                  {turnBadge.text}
                </span>
                {turnBadge.sub && (
                  <span className="font-mono-tech hidden border-l border-[#f4f1ea]/25 pl-2.5 text-[10px] font-bold text-[#f4f1ea]/75 md:inline">
                    {turnBadge.sub}
                  </span>
                )}
              </div>
            </div>

            {/* Team B Block */}
            {!isPartyFFA ? (
              <div className="brutal-slab flex w-fit max-w-full flex-col items-end justify-self-end px-2 py-1.5 sm:min-w-[118px] sm:px-3 sm:py-2">
                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2.5">
                  {teamB.map((f) => (
                    <div
                      key={f.id}
                      className={`font-mono-tech flex items-center gap-1 text-[10px] font-bold transition sm:gap-1.5 sm:text-[11px] ${
                        f.alive ? 'opacity-100' : 'line-through opacity-30'
                      }`}
                    >
                      {f.teetering && f.alive && (
                        <span className="animate-pulse bg-[#e63218] px-1 text-[8px] font-bold text-[#f4f1ea] sm:text-[9px]">
                          EDGE
                        </span>
                      )}
                      <span>{f.shortLabel}</span>
                      <span className="h-2 w-2 shrink-0 sm:h-2.5 sm:w-2.5" style={{ backgroundColor: f.color }} />
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex items-center gap-1 sm:mt-1.5">
                  {Array.from({ length: hud.roundsToWin }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-4 border border-[#111110] sm:w-6 ${
                        i < hud.scoreB ? 'bg-[#e63218]' : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div />
            )}
          </div>

          {/* Center Event Slab (KO / HEAVY BLOW / GRIP SAVE) */}
          {hud.banner && (
            <div className="pointer-events-none fixed inset-x-0 top-[76px] flex justify-center px-4 sm:top-[80px]">
              <div
                key={hud.banner.id}
                className={`stamp-slab border-2 border-[#111110] px-5 py-2 text-center shadow-[5px_5px_0_#111110] sm:px-6 ${
                  hud.banner.tone === 'red'
                    ? 'bg-[#e63218] text-[#f4f1ea]'
                    : hud.banner.tone === 'blue'
                      ? 'bg-[#1646d8] text-[#f4f1ea]'
                      : hud.banner.tone === 'teal'
                        ? 'bg-[#0b7a6e] text-[#f4f1ea]'
                        : hud.banner.tone === 'ink'
                          ? 'bg-[#111110] text-[#f4f1ea]'
                          : 'bg-[#f4f1ea] text-[#111110]'
                }`}
              >
                <div className="font-display text-2xl leading-none font-black tracking-wide sm:text-4xl">
                  {hud.banner.text}
                </div>
                {hud.banner.subtext && (
                  <div className="font-mono-tech mt-1 text-[9px] font-bold tracking-widest opacity-85 sm:text-[10px]">
                    {hud.banner.subtext}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Floating Callouts */}
          {hud.emotes.length > 0 && (
            <div className="pointer-events-none fixed bottom-20 left-3 flex flex-col gap-1.5 sm:bottom-16 sm:left-4">
              {hud.emotes.map((em) => (
                <div
                  key={em.id}
                  className="emote-float brutal-flat flex items-center text-[10px] font-bold"
                >
                  <span
                    className="font-mono-tech px-2 py-1 text-[#f4f1ea]"
                    style={{ backgroundColor: em.color }}
                  >
                    {em.sender}
                  </span>
                  <span className="font-mono-tech px-2.5 py-1 text-[#111110]">{em.text}</span>
                </div>
              ))}
            </div>
          )}

          {/* Bottom Zone: Floating Mobile Aim Telemetry + Bottom Action Strip */}
          <div className="flex flex-col gap-2">
            {/* Mobile-First Floating Aim Telemetry / First-Flick Hint */}
            <div className="flex justify-center md:hidden">
              {hud.aim.active ? (
                hud.aim.inCancelZone ? (
                  <div className="border-2 border-[#111110] bg-[#111110] px-3.5 py-1.5 font-mono-tech text-[10px] font-bold tracking-wider text-[#f4f1ea] shadow-[3px_3px_0_#e63218]">
                    PULL BACK TO AIM // RELEASE TO CANCEL
                  </div>
                ) : (
                  <div className="brutal-slab flex items-center gap-2.5 px-3 py-1.5 font-mono-tech text-[10px] font-bold">
                    <span>{hud.aim.strikeZone}</span>
                    {hud.aim.gripBonusPct > 0 && (
                      <span className="bg-[#0b7a6e] px-1 py-0.5 text-[8px] text-[#f4f1ea]">
                        +{hud.aim.gripBonusPct}%
                      </span>
                    )}
                    <div className="flex items-center gap-[2px]">
                      {Array.from({ length: 12 }).map((_, i) => {
                        const on = i < filledSegments;
                        const hot = i >= 9;
                        return (
                          <span
                            key={i}
                            className={`h-2.5 w-1.5 ${
                              on ? (hot ? 'bg-[#e63218]' : 'bg-[#111110]') : 'bg-[#111110]/15'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <span className="w-7 text-right">{hud.aim.powerPct}%</span>
                    <span
                      className={`border-l border-[#111110]/25 pl-2 text-[9px] ${
                        hud.aim.spinLabel === 'STRAIGHT' ? 'text-[#57534c]' : 'text-[#e63218]'
                      }`}
                    >
                      {hud.aim.spinLabel === 'STRAIGHT'
                        ? 'STR'
                        : hud.aim.spinLabel.replace(' SPIN', '')}
                    </span>
                  </div>
                )
              ) : !hud.hasFlickedOnce && hud.turnPhase === 'aiming' ? (
                <div className="brutal-slab px-3 py-1.5 font-mono-tech text-[9px] font-bold uppercase tracking-wider text-[#111110]">
                  PULL BACK FROM PEN TO FLICK // 2-FINGER TAP CANCELS
                </div>
              ) : null}
            </div>

            {/* Bottom Edge Bar: Hop + Emotes | Desktop Aim Telemetry | Utility Strip */}
            <div className="flex items-end justify-between gap-2">
              {/* Bottom-Left: 44px thumb-friendly HOP & Emotes */}
              <div className="pointer-events-auto relative flex items-center">
                <button
                  onClick={() => engineRef.current?.toggleHop()}
                  className={`flex h-11 cursor-pointer items-center gap-1.5 border-2 border-[#111110] px-3.5 font-mono-tech text-[11px] font-bold tracking-wider uppercase shadow-[3px_3px_0_#111110] transition sm:h-9 sm:px-3 sm:text-[10px] ${
                    hud.hopEnabled
                      ? 'bg-[#e63218] text-[#f4f1ea]'
                      : 'bg-[#f4f1ea] text-[#111110] hover:bg-[#111110] hover:text-[#f4f1ea]'
                  }`}
                  title="Toggle Hop Flick (H or Shift)"
                >
                  <ArrowUpFromLine className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span>
                    <span className="hidden sm:inline">[H] </span>
                    HOP {hud.hopEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                {hud.mode !== 'single' && (
                  <div className="relative ml-2">
                    <button
                      onClick={() => {
                        setShowEmotes((v) => !v);
                        setShowMobileMenu(false);
                      }}
                      className="brutal-slab flex h-11 w-11 cursor-pointer items-center justify-center text-[#111110] hover:bg-[#111110] hover:text-[#f4f1ea] sm:h-9 sm:w-9"
                      title="Quick Callout"
                    >
                      <MessageSquare className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    </button>
                    {showEmotes && (
                      <div className="brutal-panel absolute bottom-13 left-0 grid w-48 grid-cols-2 border-2 border-[#111110] sm:bottom-11 sm:w-44">
                        {QUICK_EMOTES.map((em) => (
                          <button
                            key={em}
                            onClick={() => {
                              engineRef.current?.sendEmote(em);
                              setShowEmotes(false);
                            }}
                            className="min-h-[38px] cursor-pointer border border-[#111110]/30 bg-[#f4f1ea] px-2 py-1.5 text-left font-mono-tech text-[10px] font-bold text-[#111110] hover:bg-[#111110] hover:text-[#f4f1ea] sm:min-h-0 sm:text-[9px]"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Desktop Bottom-Center Aim Telemetry (md+) */}
              <div className="hidden justify-center md:flex">
                {hud.aim.active ? (
                  hud.aim.inCancelZone ? (
                    <div className="border-2 border-[#111110] bg-[#111110] px-3.5 py-1.5 font-mono-tech text-[10px] font-bold tracking-wider text-[#f4f1ea] shadow-[3px_3px_0_#e63218]">
                      PULL BACK TO AIM // RELEASE TO CANCEL
                    </div>
                  ) : (
                    <div className="brutal-slab flex items-center gap-3 px-3 py-1.5 font-mono-tech text-[10px] font-bold">
                      <span className="text-[#111110]">{hud.aim.strikeZone}</span>
                      {hud.aim.gripBonusPct > 0 && (
                        <span className="bg-[#0b7a6e] px-1.5 py-0.5 text-[9px] text-[#f4f1ea]">
                          +{hud.aim.gripBonusPct}% BITE
                        </span>
                      )}
                      <div className="flex items-center gap-[2px]">
                        {Array.from({ length: 12 }).map((_, i) => {
                          const on = i < filledSegments;
                          const hot = i >= 9;
                          return (
                            <span
                              key={i}
                              className={`h-3 w-1.5 ${
                                on ? (hot ? 'bg-[#e63218]' : 'bg-[#111110]') : 'bg-[#111110]/15'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <span className="w-8 text-right text-[11px]">{hud.aim.powerPct}%</span>
                      <span
                        className={`border-l border-[#111110]/25 pl-2.5 text-[9px] ${
                          hud.aim.spinLabel === 'STRAIGHT' ? 'text-[#57534c]' : 'text-[#e63218]'
                        }`}
                      >
                        {hud.aim.spinLabel}
                      </span>
                      <span className="border-l border-[#111110]/25 pl-2.5 text-[9px] text-[#57534c]">
                        {hud.aim.massGrams.toFixed(1)}G · μ{hud.aim.effectiveMu.toFixed(2)}
                      </span>
                    </div>
                  )
                ) : !hud.hasFlickedOnce && hud.turnPhase === 'aiming' ? (
                  <div className="brutal-slab px-3.5 py-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[#111110]">
                    DRAG BACK FROM PEN TO FLICK // HIT CAP OR TIP FOR SPIN
                  </div>
                ) : null}
              </div>

              {/* Bottom-Right: Mobile 44px Compact Strip + Collapsible Menu Drawer (< sm) */}
              <div className="pointer-events-auto relative flex items-center sm:hidden">
                <div className="brutal-slab flex items-stretch divide-x-2 divide-[#111110]">
                  <button
                    onClick={() => engineRef.current?.cycleCameraPreset()}
                    className="flex h-11 cursor-pointer items-center gap-1 px-3 font-mono-tech text-[10px] font-bold uppercase text-[#111110] active:bg-[#111110] active:text-[#f4f1ea]"
                    title="Cycle Camera"
                  >
                    <Camera className="h-4 w-4" />
                    <span>{hud.cameraPreset}</span>
                  </button>
                  <button
                    onClick={() => engineRef.current?.resetCamera()}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center text-[#111110] active:bg-[#111110] active:text-[#f4f1ea]"
                    title="Reset Camera View"
                  >
                    <Crosshair className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      setShowMobileMenu((v) => !v);
                      setShowEmotes(false);
                    }}
                    className={`flex h-11 w-11 cursor-pointer items-center justify-center transition ${
                      showMobileMenu ? 'bg-[#111110] text-[#f4f1ea]' : 'text-[#111110]'
                    }`}
                    title="Match Menu"
                  >
                    {showMobileMenu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                  </button>
                </div>

                {showMobileMenu && (
                  <div className="brutal-panel absolute right-0 bottom-13 flex w-44 flex-col divide-y-2 divide-[#111110]">
                    <button
                      onClick={() => {
                        handleToggleMute();
                        setShowMobileMenu(false);
                      }}
                      className="flex min-h-[42px] cursor-pointer items-center justify-between px-3 py-2 font-mono-tech text-[11px] font-bold uppercase text-[#111110] active:bg-[#111110] active:text-[#f4f1ea]"
                    >
                      <span>{hud.muted ? 'UNMUTE' : 'MUTE'}</span>
                      {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <button
                      onClick={() => {
                        setShowMobileMenu(false);
                        handleOpenHelp();
                      }}
                      className="flex min-h-[42px] cursor-pointer items-center justify-between px-3 py-2 font-mono-tech text-[11px] font-bold uppercase text-[#111110] active:bg-[#111110] active:text-[#f4f1ea]"
                    >
                      <span>CONTROLS</span>
                      <HelpCircle className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setShowMobileMenu(false);
                        engineRef.current?.restartMatch();
                      }}
                      className="flex min-h-[42px] cursor-pointer items-center justify-between px-3 py-2 font-mono-tech text-[11px] font-bold uppercase text-[#111110] active:bg-[#111110] active:text-[#f4f1ea]"
                    >
                      <span>RESTART</span>
                      <RotateCcw className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => {
                        setShowMobileMenu(false);
                        handleGoToMenu();
                      }}
                      className="flex min-h-[42px] cursor-pointer items-center justify-between bg-[#e63218] px-3 py-2 font-mono-tech text-[11px] font-bold uppercase text-[#f4f1ea]"
                    >
                      <span>{netRole ? 'LEAVE MATCH' : 'MAIN MENU'}</span>
                      <Home className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop Bottom-Right Joined Icon Strip (sm+) */}
              <div className="brutal-slab pointer-events-auto hidden items-stretch divide-x-2 divide-[#111110] sm:flex">
                <button
                  onClick={() => engineRef.current?.cycleCameraPreset()}
                  className="flex h-9 cursor-pointer items-center gap-1.5 px-2.5 font-mono-tech text-[10px] font-bold uppercase text-[#111110] transition hover:bg-[#111110] hover:text-[#f4f1ea]"
                  title="Cycle Camera (C)"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>{hud.cameraPreset}</span>
                </button>
                <button
                  onClick={handleToggleMute}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center text-[#111110] transition hover:bg-[#111110] hover:text-[#f4f1ea]"
                  title={hud.muted ? 'Unmute' : 'Mute'}
                >
                  {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  onClick={handleOpenHelp}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center text-[#111110] transition hover:bg-[#111110] hover:text-[#f4f1ea]"
                  title="Controls"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => engineRef.current?.restartMatch()}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center text-[#111110] transition hover:bg-[#111110] hover:text-[#f4f1ea]"
                  title="Restart Match"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={handleGoToMenu}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center text-[#111110] transition hover:bg-[#e63218] hover:text-[#f4f1ea]"
                  title={netRole ? 'Leave LAN match' : 'Main Menu'}
                >
                  <Home className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. BRUTALIST ROUND / MATCH RESULT SLAB                              */}
      {/* =================================================================== */}
      {hud?.screen === 'playing' &&
        (hud.turnPhase === 'round_end' || hud.turnPhase === 'match_end') && (
          <div className="safe-inset-hud fixed inset-0 z-30 flex items-center justify-center bg-[#111110]/55 p-4">
            <div className="brutal-panel w-full max-w-sm text-[#111110]">
              <div className="flex items-center justify-between border-b-2 border-[#111110] bg-[#111110] px-4 py-2 text-[#f4f1ea]">
                <span className="font-mono-tech text-[10px] font-bold tracking-[0.18em]">
                  {hud.turnPhase === 'match_end'
                    ? 'MATCH RESULT'
                    : isParty
                      ? `PARTY · ${hud.playerCount} PENS · ROUND 0${hud.roundNumber}`
                      : `ROUND 0${hud.roundNumber}`}
                </span>
                <span className="h-2 w-2 bg-[#e63218]" />
              </div>

              <div className="p-5">
                <h2 className="font-display text-4xl leading-[0.92] font-black tracking-tight text-[#111110]">
                  {hud.winnerText}
                </h2>

                {!isParty && (
                  <div className="font-mono-tech mt-4 flex items-center justify-between border-2 border-[#111110] bg-[#e6e1d5] px-4 py-2.5 text-xl font-bold">
                    <span className="text-[#1646d8]">P1 · {hud.scoreA}</span>
                    <span className="text-xs text-[#57534c]">//</span>
                    <span className="text-[#e63218]">
                      {hud.scoreB} · {teamB[0]?.shortLabel ?? 'P2'}
                    </span>
                  </div>
                )}

                {isParty && hud.partyFormat === 'teams' && (
                  <div className="font-mono-tech mt-3 flex items-center justify-between border-2 border-[#111110] bg-[#e6e1d5] px-3 py-2 text-lg font-bold">
                    <span className="text-[#1646d8]">BLUE · {hud.scoreA}</span>
                    <span className="text-xs text-[#57534c]">//</span>
                    <span className="text-[#e63218]">{hud.scoreB} · RED</span>
                  </div>
                )}

                {isParty && hud.partyFormat === 'ffa' && (
                  <div className="font-mono-tech mt-3 flex flex-wrap gap-1 border-2 border-[#111110] bg-[#e6e1d5] p-2 text-[10px] font-bold">
                    {partyScoreList.map((f) => (
                      <span key={f.id} className="flex items-center gap-1 bg-[#f4f1ea] px-1.5 py-1">
                        <span className="h-2 w-2" style={{ backgroundColor: f.color }} />
                        {f.shortLabel} ×{f.score}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-5 flex gap-2">
                  <button
                    onClick={() => engineRef.current?.returnToSetup()}
                    className="min-h-[46px] flex-1 cursor-pointer border-2 border-[#111110] bg-[#f4f1ea] px-3 py-2.5 font-mono-tech text-[11px] font-bold uppercase text-[#111110] transition hover:bg-[#111110] hover:text-[#f4f1ea]"
                  >
                    PENS
                  </button>
                  <button
                    onClick={() => engineRef.current?.nextRoundOrWave()}
                    className="brutal-btn font-display flex min-h-[46px] flex-[1.6] cursor-pointer items-center justify-center gap-2 bg-[#e63218] px-4 py-2 text-xl leading-none font-black text-[#f4f1ea] hover:bg-[#111110]"
                  >
                    {hud.turnPhase === 'match_end' ? 'REMATCH' : 'NEXT ROUND'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      <ControlsHelpModal open={showHelp} onClose={() => setShowHelp(false)} />
    </div>
  );
}

export default App;

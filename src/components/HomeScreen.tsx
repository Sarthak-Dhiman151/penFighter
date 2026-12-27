import React, { useEffect, useState } from 'react';
import { ArrowRight, HelpCircle, Volume2, VolumeX } from 'lucide-react';
import { PEN_MAP } from '../game/pensData';
import { computeEffectiveGripMu } from '../game/physics';
import { CareerStats, GameMode, PenBarrelStyle } from '../game/types';

interface HomeScreenProps {
  muted: boolean;
  demoMatchLabel: string;
  equippedPenId: PenBarrelStyle;
  career: CareerStats;
  modalOpen: boolean;
  onQuickPlay: () => void;
  onSelectMode: (mode: GameMode) => void;
  onLanParty: () => void;
  onOpenArmory: () => void;
  onToggleMute: () => void;
  onOpenHelp: () => void;
  onFocusIndex: (idx: number) => void;
}

interface MenuItem {
  index: string;
  label: string;
  shortLabel: string;
  tag: string;
  desc: string;
  primary?: boolean;
  action: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  muted,
  demoMatchLabel,
  equippedPenId,
  career,
  modalOpen,
  onQuickPlay,
  onSelectMode,
  onLanParty,
  onOpenArmory,
  onToggleMute,
  onOpenHelp,
  onFocusIndex,
}) => {
  const [focused, setFocused] = useState(0);
  const equipped = PEN_MAP[equippedPenId];
  const equippedMu = computeEffectiveGripMu(equipped);

  const items: MenuItem[] = [
    {
      index: '01',
      label: 'QUICK PLAY',
      shortLabel: 'QUICK PLAY',
      tag: 'INSTANT',
      desc: `Launch 1v1 match immediately with ${equipped.name.toUpperCase()} (${equipped.gramsDisplay.toFixed(1)}G · μ${equippedMu.toFixed(2)}).`,
      primary: true,
      action: onQuickPlay,
    },
    {
      index: '02',
      label: 'VERSUS AI',
      shortLabel: 'VS AI',
      tag: '1P DUEL',
      desc: 'Best-of-3 classroom match. Choose your pen, rival, desk arena, and AI tier.',
      action: () => onSelectMode('single'),
    },
    {
      index: '03',
      label: 'SAME-SCREEN DUEL',
      shortLabel: '1V1 DUEL',
      tag: '1V1 VS',
      desc: 'Pass-and-play head-to-head on one screen or dual keyboard on desktop.',
      action: () => onSelectMode('same_screen_vs'),
    },
    {
      index: '04',
      label: 'PARTY — 2 TO 8',
      shortLabel: 'PARTY 2-8',
      tag: '8 PENS',
      desc: 'Pass-and-play brawl for up to 8 pens. Mix local humans and AI, teams or free-for-all.',
      action: () => onSelectMode('party'),
    },
    {
      index: '05',
      label: 'LAN PARTY — WIFI',
      shortLabel: 'LAN WIFI',
      tag: '2-8 PHONES',
      desc: 'Real phones, one WiFi. Host a room, friends tap to join — up to 8 pens, no internet needed.',
      action: onLanParty,
    },
    {
      index: '06',
      label: 'PEN ARMORY',
      shortLabel: 'ARMORY',
      tag: '08 MODELS',
      desc: 'Inspect all 8 3D Indian-inspired pens, mass classes, and 3-zone grip friction.',
      action: onOpenArmory,
    },
  ];

  useEffect(() => {
    onFocusIndex(focused);
  }, [focused, onFocusIndex]);

  useEffect(() => {
    if (modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setFocused((prev) => (prev + 1) % items.length);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setFocused((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        items[focused]?.action();
      } else if (e.code === 'KeyM') {
        onToggleMute();
      } else if (e.code === 'Slash' || e.code === 'KeyH') {
        onOpenHelp();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused, modalOpen, onToggleMute, onOpenHelp, onQuickPlay, onSelectMode, onOpenArmory]);

  const activeItem = items[focused] ?? items[0];
  const pad2 = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="menu-vignette pointer-events-none fixed inset-0 z-20 flex flex-col justify-between text-[#142242]">
      {/* ================================================================= */}
      {/* TOP NOTEBOOK HEADER STRIP                                         */}
      {/* ================================================================= */}
      <header className="safe-top px-3 pt-2 sm:px-7 sm:pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="brutal-slab pointer-events-auto inline-flex min-w-0 items-center gap-2.5 px-3 py-1.5">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[#142242] bg-[#d4261a]" />
            <span className="font-mono-tech truncate text-xs font-bold tracking-[0.14em] text-[#142242]">
              CLASS VII-B // LAST BENCH NOTEBOOK
            </span>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-2">
            {demoMatchLabel && (
              <div className="brutal-slab hidden items-center gap-2 px-3 py-1.5 md:flex">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#d4261a]" />
                <span className="font-mono-tech text-xs font-bold tracking-wider text-[#142242]">
                  DESK LIVE // {demoMatchLabel}
                </span>
              </div>
            )}

            <div className="flex gap-1.5">
              <button
                onClick={onToggleMute}
                className="brutal-btn flex h-10 w-10 cursor-pointer items-center justify-center bg-[#f6f0e2] text-[#142242] transition hover:bg-[#d4261a] hover:text-[#f6f0e2] sm:h-9 sm:w-9"
                title={muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                onClick={onOpenHelp}
                className="brutal-btn flex h-10 w-10 cursor-pointer items-center justify-center bg-[#f6f0e2] text-[#142242] transition hover:bg-[#142242] hover:text-[#f6f0e2] sm:h-9 sm:w-9"
                title="Controls & Physics Guide (H)"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* CRUMPLED NOTEBOOK SHEET — TITLE & HAND-DRAWN PEN COMMAND MENU     */}
      {/* ================================================================= */}
      <main className="flex flex-1 flex-col justify-end px-3 pb-2 md:justify-center md:px-7 md:py-3">
        <div className="brutal-panel pointer-events-auto relative w-full max-w-[420px] p-4 sm:p-5">
          {/* Masking tape strip holding the crumpled notebook sheet */}
          <div className="paper-tape pointer-events-none absolute -top-2.5 left-1/2 h-5 w-28 -translate-x-1/2 -rotate-2" />

          {/* Notebook page header & hand-sketched PEN FIGHT title */}
          <div className="notebook-margin pl-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[11px] font-bold tracking-[0.16em] text-[#d4261a]">
                PAGE No. 01 // BACKBENCH RULES
              </span>
              <span className="font-mono-tech rotate-[-3deg] border border-[#d4261a] px-1.5 py-0.2 text-[10px] font-bold text-[#d4261a]">
                360Hz INK
              </span>
            </div>

            <h1 className="font-display mt-1 text-[48px] leading-[0.86] font-bold tracking-tight text-[#142242] sm:text-[64px]">
              PEN FIGHT
            </h1>

            {/* Hand-drawn red ballpoint pen double-underline doodle */}
            <svg
              viewBox="0 0 260 14"
              className="mt-0.5 h-3 w-48 text-[#d4261a]"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 6 C 72 2, 168 10, 256 4"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <path
                d="M12 11 C 88 8, 174 13, 232 9"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>

            <p className="font-mono-tech mt-1 text-xs font-bold tracking-wider text-[#4e5668]">
              WEIGHT · TORQUE · RUBBER GRIP
            </p>
          </div>

          {/* Mobile Compact Command Grid (< md) */}
          <nav className="mt-3 border-2 border-[#142242] md:hidden" aria-label="Main menu mobile">
            <button
              onClick={items[0].action}
              className="flex min-h-[50px] w-full cursor-pointer items-center justify-between border-b-2 border-[#142242] bg-[#e63218] px-3.5 py-2 text-left text-[#f6f0e2]"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono-tech text-xs font-bold text-[#f6f0e2]/90">01.</span>
                <div>
                  <div className="font-display text-2xl leading-none font-bold tracking-wide">
                    QUICK PLAY
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] font-bold text-[#f6f0e2]/90">
                    {equipped.name.toUpperCase()} · {equipped.gramsDisplay.toFixed(1)}G · μ{equippedMu.toFixed(2)}
                  </div>
                </div>
              </div>
              <ArrowRight className="h-5 w-5 shrink-0" />
            </button>

            <div className="grid grid-cols-2">
              {items.slice(1).map((item, idx) => (
                <button
                  key={item.index}
                  onClick={item.action}
                  className={`flex min-h-[48px] cursor-pointer flex-col justify-between border-[#142242]/45 px-3 py-2 text-left transition active:bg-[#111110] active:text-[#f6f0e2] ${
                    idx % 2 === 0 ? 'border-r' : ''
                  } ${idx >= 2 ? 'border-t' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono-tech text-[10px] font-bold text-[#d4261a]">
                      {item.index}.
                    </span>
                    <span className="font-mono-tech text-[9px] font-bold tracking-wider text-[#4e5668]">
                      {item.tag}
                    </span>
                  </div>
                  <div className="font-display mt-0.5 flex items-center justify-between text-xl leading-none font-bold text-[#142242]">
                    <span>{item.shortLabel}</span>
                  </div>
                </button>
              ))}
            </div>
          </nav>

          {/* Desktop Vertical Ruled-Notebook Command Stack (md+) */}
          <nav
            className="thin-scroll touch-scroll-y mt-3.5 hidden max-h-[44vh] overflow-y-auto border-y-2 border-[#142242] md:block"
            aria-label="Main menu"
          >
            {items.map((item, idx) => {
              const isActive = idx === focused;
              return (
                <button
                  key={item.index}
                  onMouseEnter={() => setFocused(idx)}
                  onFocus={() => setFocused(idx)}
                  onClick={item.action}
                  className={`group relative flex w-full cursor-pointer items-center justify-between border-b border-dashed border-[#142242]/35 px-3 py-2.5 text-left transition-all duration-100 last:border-b-0 ${
                    isActive
                      ? item.primary
                        ? 'bg-[#e63218] text-[#f6f0e2]'
                        : 'bg-[#111110] text-[#f6f0e2]'
                      : 'text-[#142242] hover:bg-[#e6e1d5]'
                  }`}
                >
                  <div className="flex items-baseline gap-3">
                    <span
                      className={`font-mono-tech text-xs font-bold ${
                        isActive
                          ? 'text-[#f6f0e2]'
                          : 'text-[#d4261a]'
                      }`}
                    >
                      {item.index}.
                    </span>
                    <span className="font-display text-[25px] leading-none font-bold tracking-[0.02em]">
                      {item.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono-tech text-[11px] font-bold tracking-wider ${
                        isActive ? 'text-[#f6f0e2]/90' : 'text-[#4e5668]'
                      }`}
                    >
                      [{item.tag}]
                    </span>
                    <ArrowRight
                      className={`h-4 w-4 transition-transform duration-100 ${
                        isActive ? 'translate-x-0.5 opacity-100' : '-translate-x-1 opacity-0'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Hand-written margin note strip */}
          <div className="notebook-margin mt-3 hidden pl-3 md:block">
            <p className="text-xs leading-snug font-bold text-[#142242]/90">
              ✎ {activeItem.desc}
            </p>
          </div>
        </div>
      </main>

      {/* ================================================================= */}
      {/* BOTTOM NOTEBOOK TALLY BAR                                         */}
      {/* ================================================================= */}
      <footer className="safe-bottom px-3 pb-2 sm:px-7 sm:pb-3">
        <div className="brutal-slab flex items-center justify-between gap-2 px-3.5 py-1.5">
          <div className="font-mono-tech hidden items-center gap-4 text-xs font-bold tracking-wider text-[#4e5668] md:flex">
            <span>[↑↓] SELECT</span>
            <span>[ENTER] START</span>
            <span>[DRAG] ORBIT DESK</span>
          </div>

          <div className="font-mono-tech text-[11px] font-bold tracking-wider text-[#4e5668] md:hidden">
            ✎ DRAG DESK TO ORBIT
          </div>

          <div className="font-mono-tech flex items-center gap-3 text-xs font-bold tracking-[0.1em] text-[#142242]">
            <span>
              WINS: <strong className="text-[#d4261a]">{pad2(career.wins)}</strong>
            </span>
            <span className="text-[#142242]/35">|</span>
            <span>
              KO: <strong className="text-[#142242]">{pad2(career.kos)}</strong>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};

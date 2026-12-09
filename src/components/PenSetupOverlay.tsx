import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Minus,
  Plus,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { ARENA_SPECS, PEN_MAP, PEN_SPECS, PARTY_COLORS } from '../game/pensData';
import { TABLE_MAP, TABLE_SURFACES } from '../game/surfaces';
import { computeEffectiveGripMu } from '../game/physics';
import {
  ArenaSpec,
  Difficulty,
  GameMode,
  PartyFormat,
  PenBarrelStyle,
  TableScale,
  TableSurfaceId,
} from '../game/types';
import { TABLE_SCALE_LABELS } from '../game/arenaSizing';

interface PenSetupOverlayProps {
  armoryMode?: boolean;
  mode: GameMode;
  arenaId: ArenaSpec['id'];
  difficulty: Difficulty;
  p1PenId: PenBarrelStyle;
  p2PenId: PenBarrelStyle;
  aiPenId: PenBarrelStyle;
  activeSlot: 'p1' | 'p2' | 'ai';
  onChangeSlot: (slot: 'p1' | 'p2' | 'ai') => void;
  onSelectPen: (penId: PenBarrelStyle) => void;
  onChangeArena: (arenaId: ArenaSpec['id']) => void;
  surfaceId: TableSurfaceId;
  onChangeSurface: (id: TableSurfaceId) => void;
  playerCount: number;
  humanCount: number;
  partyFormat: PartyFormat;
  tableScale: TableScale;
  partyPens: PenBarrelStyle[];
  onChangePlayerCount: (n: number) => void;
  onChangeHumanCount: (n: number) => void;
  onChangePartyFormat: (f: PartyFormat) => void;
  onChangeTableScale: (s: TableScale) => void;
  onSetPartyPen: (index: number, penId: PenBarrelStyle) => void;
  onChangeDifficulty: (d: Difficulty) => void;
  onBack: () => void;
  onStart: () => void;
}

const STAT_ROWS: Array<{ key: 'weight' | 'grip' | 'spin' | 'power'; label: string }> = [
  { key: 'weight', label: 'MASS' },
  { key: 'grip', label: 'GRIP' },
  { key: 'spin', label: 'SPIN' },
  { key: 'power', label: 'IMPACT' },
];

function Stepper({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#111110]/15 py-2 last:border-b-0">
      <span className="font-mono-tech text-[11px] font-bold tracking-wider text-[#111110]">{label}</span>
      <div className="flex items-center border border-[#111110]">
        <button
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={disabled || value <= min}
          className="flex h-8 w-8 items-center justify-center border-r border-[#111110] text-[#111110] disabled:opacity-30"
          aria-label={`Decrease ${label}`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="font-mono-tech w-9 text-center text-sm font-bold">{value}</span>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={disabled || value >= max}
          className="flex h-8 w-8 items-center justify-center border-l border-[#111110] text-[#111110] disabled:opacity-30"
          aria-label={`Increase ${label}`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function ChoiceRow<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#111110]/15 py-2 last:border-b-0">
      <span className="font-mono-tech text-[11px] font-bold tracking-wider text-[#111110]">{label}</span>
      <div className="flex border border-[#111110]">
        {options.map((option) => (
          <button
            key={option.value}
            onClick={() => onChange(option.value)}
            disabled={disabled}
            className={`min-h-[32px] border-r border-[#111110] px-2.5 font-mono-tech text-[10px] font-bold uppercase last:border-r-0 disabled:opacity-40 ${
              value === option.value
                ? 'bg-[#e63218] text-[#f4f1ea]'
                : 'bg-[#f4f1ea] text-[#111110] hover:bg-[#e6e1d5]'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StatsPanel({ penId, armoryMode = false }: { penId: PenBarrelStyle; armoryMode?: boolean }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const spec = PEN_MAP[penId];
  const effMu = computeEffectiveGripMu(spec);

  return (
    <aside className="brutal-panel flex h-full min-h-0 w-full flex-col text-[#111110]">
      <div className="flex shrink-0 items-center justify-between border-b-2 border-[#111110] bg-[#111110] px-4 py-2 text-[#f4f1ea]">
        <span className="font-mono-tech text-[10px] font-bold tracking-[0.18em]">{spec.brand}</span>
        <span className="font-mono-tech text-[11px] font-bold">{spec.priceTag}</span>
      </div>

      <div className="thin-scroll touch-scroll-y min-h-0 flex-1 overflow-y-auto p-4">
        <div className="font-mono-tech text-[9px] font-bold tracking-[0.16em] text-[#57534c]">
          {spec.weightClass} // {spec.archetype}
        </div>
        <h2 className="font-display mt-1 text-[34px] leading-[0.92] font-black tracking-tight">{spec.name}</h2>
        <p className="mt-2 text-xs leading-relaxed text-[#3d3934]">{spec.tagline}</p>

        <div className="notebook-margin mt-4 space-y-3 pl-3">
          {STAT_ROWS.map((row) => {
            const value = spec.stats[row.key];
            return (
              <div key={row.key}>
                <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px] font-bold">
                  <span>{row.label}</span>
                  <span>{value}</span>
                </div>
                <div className="h-2.5 border-[1.5px] border-[#111110] bg-[#e6e1d5]">
                  <div className="pen-hatch-fill h-full" style={{ width: `${value}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <button
          onClick={() => setDetailsOpen((open) => !open)}
          className="mt-5 flex w-full items-center justify-between border-y border-[#111110] py-2 font-mono-tech text-[10px] font-bold tracking-[0.14em]"
        >
          DETAILS
          {detailsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {detailsOpen && (
          <div className="pt-3">
            <div className="grid grid-cols-3 border border-[#111110]">
              {[
                { label: 'MASS', value: `${spec.gramsDisplay.toFixed(1)}G` },
                { label: 'GRIP μ', value: effMu.toFixed(2) },
                { label: 'BITE', value: `${spec.gripTack.toFixed(2)}×` },
              ].map((item, index) => (
                <div key={item.label} className={`p-2 ${index < 2 ? 'border-r border-[#111110]' : ''}`}>
                  <div className="font-mono-tech text-[8px] font-bold text-[#57534c]">{item.label}</div>
                  <div className="font-mono-tech mt-1 text-xs font-bold">{item.value}</div>
                </div>
              ))}
            </div>

            <div className="font-mono-tech mt-4 text-[9px] font-bold tracking-wider text-[#57534c]">FRICTION ZONES</div>
            <div className="mt-2 space-y-2">
              {[
                { label: 'CAP', value: spec.capFriction },
                { label: 'BARREL', value: spec.barrelFriction },
                { label: 'GRIP', value: spec.gripFriction },
              ].map((zone) => (
                <div key={zone.label} className="flex items-center gap-2">
                  <span className="font-mono-tech w-14 text-[9px] font-bold">{zone.label}</span>
                  <div className="h-2 flex-1 border border-[#111110] bg-[#e6e1d5]">
                    <div className="pen-hatch-fill h-full" style={{ width: `${Math.min(100, zone.value * 100)}%` }} />
                  </div>
                  <span className="font-mono-tech w-8 text-right text-[9px] font-bold">{zone.value.toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div className="font-mono-tech mt-4 flex items-center justify-between text-[9px] font-bold text-[#57534c]">
              <span>MATERIAL</span>
              <span className="text-[#111110]">{spec.gripMaterial}</span>
            </div>
            {armoryMode && (
              <div className="font-mono-tech mt-2 flex items-center justify-between text-[9px] font-bold text-[#57534c]">
                <span>RESTITUTION</span>
                <span className="text-[#111110]">{spec.restitution.toFixed(2)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

export const PenSetupOverlay: React.FC<PenSetupOverlayProps> = ({
  armoryMode = false,
  mode,
  arenaId,
  difficulty,
  p1PenId,
  p2PenId,
  aiPenId,
  activeSlot,
  onChangeSlot,
  onSelectPen,
  onChangeArena,
  surfaceId,
  onChangeSurface,
  playerCount,
  humanCount,
  partyFormat,
  tableScale,
  partyPens,
  onChangePlayerCount,
  onChangeHumanCount,
  onChangePartyFormat,
  onChangeTableScale,
  onSetPartyPen,
  onChangeDifficulty,
  onBack,
  onStart,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [mobileStatsOpen, setMobileStatsOpen] = useState(false);
  const [partySlot, setPartySlot] = useState(0);

  const isParty = !armoryMode && mode === 'party';
  const hasAI =
    !armoryMode &&
    (mode === 'single' || (isParty && humanCount < playerCount));

  const effectiveSlot: 'p1' | 'p2' | 'ai' = armoryMode ? 'p1' : activeSlot;
  const partyPenId = partyPens[Math.min(partySlot, partyPens.length - 1)] ?? p1PenId;
  const selectedPenId = isParty
    ? partyPenId
    : effectiveSlot === 'p1'
      ? p1PenId
      : effectiveSlot === 'p2'
        ? p2PenId
        : aiPenId;

  const modeTitle = armoryMode
    ? 'PEN ARMORY'
    : mode === 'party'
      ? 'PARTY'
      : mode === 'single'
        ? 'VERSUS AI'
        : 'SAME-SCREEN DUEL';

  const p1LineupSlot = {
    key: 'p1',
    label: 'P1',
    penId: p1PenId,
    color: PARTY_COLORS[0],
    selected: effectiveSlot === 'p1',
    onSelect: () => onChangeSlot('p1'),
  };
  const secondLineupSlot =
    mode === 'single'
      ? {
          key: 'ai',
          label: 'AI',
          penId: aiPenId,
          color: PARTY_COLORS[1],
          selected: effectiveSlot === 'ai',
          onSelect: () => onChangeSlot('ai'),
        }
      : {
          key: 'p2',
          label: 'P2',
          penId: p2PenId,
          color: PARTY_COLORS[1],
          selected: effectiveSlot === 'p2',
          onSelect: () => onChangeSlot('p2'),
        };

  const lineup = isParty
    ? Array.from({ length: playerCount }, (_, index) => ({
        key: `party-${index}`,
        label: index < humanCount ? `P${index + 1}` : `AI${index + 1}`,
        penId: partyPens[index] ?? p1PenId,
        color: PARTY_COLORS[index % PARTY_COLORS.length],
        selected: partySlot === index,
        onSelect: () => setPartySlot(index),
      }))
    : armoryMode
      ? [p1LineupSlot]
      : [p1LineupSlot, secondLineupSlot];

  const settingsSummary = isParty
    ? `${playerCount} PENS · ${humanCount} HUMAN · ${partyFormat.toUpperCase()}${hasAI ? ` · ${difficulty.toUpperCase()}` : ''}`
    : mode === 'single'
      ? `1V1 · ${difficulty.toUpperCase()}`
      : '1V1 · LOCAL';

  const startLabel = armoryMode ? 'EQUIP & PLAY' : 'START MATCH';

  return (
    <div className="safe-inset-hud pointer-events-none fixed inset-0 z-20 flex flex-col gap-2 sm:gap-3 sm:p-4">
      {/* ============================================================== */}
      {/* TOP BAR — mode + two collapsed editors                        */}
      {/* ============================================================== */}
      <div className="pointer-events-auto relative z-40 flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          onClick={onBack}
          className="brutal-btn flex h-10 w-10 shrink-0 items-center justify-center bg-[#f4f1ea] text-[#111110] sm:w-auto sm:px-3"
          aria-label="Back to menu"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="font-mono-tech ml-1.5 hidden text-[11px] font-bold sm:inline">MENU</span>
        </button>

        <div className="hidden h-10 shrink-0 items-center border-2 border-[#111110] bg-[#111110] px-3 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#f4f1ea] lg:flex">
          {modeTitle}
        </div>

        {!armoryMode && (
          <>
            <button
              onClick={() => {
                setSettingsOpen((open) => !open);
                setTableOpen(false);
              }}
              className="flex h-10 min-w-0 flex-1 items-center gap-2 border-2 border-[#111110] bg-[#f4f1ea] px-2.5 text-left text-[#111110] sm:max-w-[360px]"
              aria-expanded={settingsOpen}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span className="font-mono-tech truncate text-[10px] font-bold tracking-wider">{settingsSummary}</span>
              <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 ${settingsOpen ? 'rotate-180' : ''}`} />
            </button>

            <button
              onClick={() => {
                setTableOpen((open) => !open);
                setSettingsOpen(false);
              }}
              className="flex h-10 min-w-0 flex-1 items-center gap-2 border-2 border-[#111110] bg-[#f4f1ea] px-2.5 text-left text-[#111110] sm:max-w-[260px]"
              aria-expanded={tableOpen}
            >
              <Table2 className="h-3.5 w-3.5 shrink-0" />
              <span className="font-mono-tech truncate text-[10px] font-bold tracking-wider">
                TABLE · {TABLE_MAP[surfaceId].name.toUpperCase()}
              </span>
              <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 ${tableOpen ? 'rotate-180' : ''}`} />
            </button>
          </>
        )}

        {armoryMode && (
          <div className="flex h-10 min-w-0 flex-1 items-center border-2 border-[#111110] bg-[#111110] px-3 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#f4f1ea]">
            PEN ARMORY // 08 MODELS
          </div>
        )}

        {/* MATCH OPTIONS EDITOR */}
        {settingsOpen && !armoryMode && (
          <>
            <button
              className="fixed inset-0 z-30 cursor-default bg-[#111110]/20"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close match options"
            />
            <div className="brutal-panel absolute left-0 top-12 z-40 max-h-[62dvh] w-[min(420px,calc(100vw-24px))] overflow-y-auto text-[#111110]">
              <div className="flex items-center justify-between border-b-2 border-[#111110] bg-[#111110] px-3 py-2 text-[#f4f1ea]">
                <span className="font-mono-tech text-[10px] font-bold tracking-[0.16em]">MATCH OPTIONS</span>
                <button onClick={() => setSettingsOpen(false)} className="flex h-7 w-7 items-center justify-center" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-3">
                {isParty && (
                  <>
                    <Stepper
                      label="PENS"
                      value={playerCount}
                      min={2}
                      max={8}
                      onChange={(n) => {
                        onChangePlayerCount(n);
                        if (humanCount > n) onChangeHumanCount(n);
                      }}
                    />
                    <Stepper label="HUMANS" value={humanCount} min={1} max={playerCount} onChange={onChangeHumanCount} />
                    <ChoiceRow
                      label="FORMAT"
                      value={partyFormat}
                      options={[
                        { value: 'ffa', label: 'FFA' },
                        { value: 'teams', label: 'TEAMS' },
                      ]}
                      onChange={onChangePartyFormat}
                    />
                  </>
                )}

                {hasAI && (
                  <ChoiceRow
                    label="DIFFICULTY"
                    value={difficulty}
                    options={[
                      { value: 'easy', label: 'EASY' },
                      { value: 'medium', label: 'MEDIUM' },
                      { value: 'hard', label: 'HARD' },
                    ]}
                    onChange={onChangeDifficulty}
                  />
                )}

                {mode === 'same_screen_vs' && (
                  <div className="font-mono-tech py-1 text-[10px] font-bold tracking-wider text-[#57534c]">
                    1V1 PASS &amp; PLAY OR DUAL KEYBOARD // FIRST TO 2 ROUNDS
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* TABLE DROPDOWN — venue, material and size in one place */}
        {tableOpen && !armoryMode && (
          <>
            <button
              className="fixed inset-0 z-30 cursor-default bg-[#111110]/20"
              onClick={() => setTableOpen(false)}
              aria-label="Close table options"
            />
            <div className="brutal-panel absolute right-0 top-12 z-40 max-h-[66dvh] w-[min(430px,calc(100vw-24px))] overflow-y-auto text-[#111110]">
              <div className="flex items-center justify-between border-b-2 border-[#111110] bg-[#111110] px-3 py-2 text-[#f4f1ea]">
                <span className="font-mono-tech text-[10px] font-bold tracking-[0.16em]">TABLE &amp; VENUE</span>
                <button onClick={() => setTableOpen(false)} className="flex h-7 w-7 items-center justify-center" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-3">
                <div className="font-mono-tech mb-2 text-[9px] font-bold tracking-[0.14em] text-[#57534c]">VENUE</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {ARENA_SPECS.map((arena) => (
                    <button
                      key={arena.id}
                      onClick={() => onChangeArena(arena.id)}
                      className={`min-h-[34px] border px-2 font-mono-tech text-[10px] font-bold uppercase ${
                        arenaId === arena.id
                          ? 'border-[#e63218] bg-[#e63218] text-[#f4f1ea]'
                          : 'border-[#111110] bg-[#f4f1ea] text-[#111110] hover:bg-[#e6e1d5]'
                      }`}
                    >
                      {arena.id === 'classic_bench' ? 'TEAK BENCH' : arena.id === 'exam_hall' ? 'EXAM HALL' : 'LAST BENCH'}
                    </button>
                  ))}
                </div>

                <div className="font-mono-tech mb-2 mt-4 text-[9px] font-bold tracking-[0.14em] text-[#57534c]">SURFACE</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TABLE_SURFACES.map((surface) => (
                    <button
                      key={surface.id}
                      onClick={() => onChangeSurface(surface.id)}
                      className={`flex min-h-[38px] items-center gap-2 border px-2 text-left ${
                        surfaceId === surface.id
                          ? 'border-[#e63218] bg-[#e63218] text-[#f4f1ea]'
                          : 'border-[#111110] bg-[#f4f1ea] text-[#111110] hover:bg-[#e6e1d5]'
                      }`}
                    >
                      <span className="h-3 w-3 shrink-0 border border-current" style={{ backgroundColor: surface.swatch }} />
                      <span className="font-display truncate text-base font-extrabold">{surface.name}</span>
                      {surfaceId === surface.id && <Check className="ml-auto h-3.5 w-3.5 shrink-0" />}
                    </button>
                  ))}
                </div>
                <p className="mt-2 min-h-[32px] text-[11px] leading-snug text-[#3d3934]">{TABLE_MAP[surfaceId].description}</p>

                {isParty && (
                  <>
                    <div className="font-mono-tech mb-2 mt-3 text-[9px] font-bold tracking-[0.14em] text-[#57534c]">TABLE SIZE</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['auto', 'compact', 'standard', 'grand'] as TableScale[]).map((scale) => (
                        <button
                          key={scale}
                          onClick={() => onChangeTableScale(scale)}
                          className={`min-h-[34px] border font-mono-tech text-[10px] font-bold uppercase ${
                            tableScale === scale
                              ? 'border-[#e63218] bg-[#e63218] text-[#f4f1ea]'
                              : 'border-[#111110] bg-[#f4f1ea] text-[#111110] hover:bg-[#e6e1d5]'
                          }`}
                        >
                          {TABLE_SCALE_LABELS[scale]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ============================================================== */}
      {/* CENTRE STAGE — large, clear 3D pen                             */}
      {/* ============================================================== */}
      <main className="relative min-h-0 flex-1 lg:pr-[304px]">
        <div className="pointer-events-none absolute bottom-2 left-0 hidden items-center gap-2 border border-[#111110] bg-[#f4f1ea]/90 px-2.5 py-1 font-mono-tech text-[9px] font-bold tracking-wider text-[#111110] sm:flex">
          DRAG PEN TO ROTATE
        </div>

        <button
          onClick={() => setMobileStatsOpen(true)}
          className="brutal-btn pointer-events-auto absolute right-0 top-0 z-20 flex h-9 items-center gap-1.5 bg-[#f4f1ea] px-3 font-mono-tech text-[10px] font-bold text-[#111110] lg:hidden"
        >
          <Info className="h-3.5 w-3.5" />
          PEN INFO
        </button>

        {/* Desktop stats panel */}
        <div className="pointer-events-auto absolute bottom-0 right-0 top-0 hidden w-[292px] lg:block">
          <StatsPanel penId={selectedPenId} armoryMode={armoryMode} />
        </div>

        {/* Mobile stats drawer */}
        {mobileStatsOpen && (
          <>
            <button
              className="pointer-events-auto fixed inset-0 z-30 bg-[#111110]/35 lg:hidden"
              onClick={() => setMobileStatsOpen(false)}
              aria-label="Close pen info"
            />
            <div className="pointer-events-auto absolute bottom-0 right-0 top-0 z-40 w-[min(300px,88vw)] lg:hidden">
              <button
                onClick={() => setMobileStatsOpen(false)}
                className="brutal-btn absolute -left-11 top-0 flex h-10 w-10 items-center justify-center bg-[#f4f1ea] text-[#111110]"
                aria-label="Close pen info"
              >
                <X className="h-4 w-4" />
              </button>
              <StatsPanel penId={selectedPenId} armoryMode={armoryMode} />
            </div>
          </>
        )}
      </main>

      {/* ============================================================== */}
      {/* BOTTOM DOCK — lineup, pen carousel, pinned Start Match         */}
      {/* ============================================================== */}
      <div className="brutal-panel pointer-events-auto relative z-30 shrink-0 overflow-hidden text-[#111110]">
        {/* Lineup */}
        <div className="border-b border-[#111110]">
          <div className="flex items-center justify-between bg-[#111110] px-3 py-1 font-mono-tech text-[9px] font-bold tracking-[0.16em] text-[#f4f1ea]">
            <span>LINEUP</span>
            <span className="hidden text-[#f4f1ea]/60 sm:inline">SELECT A SLOT, THEN A PEN</span>
          </div>
          <div className="thin-scroll touch-scroll-x flex gap-1.5 overflow-x-auto p-1.5">
            {lineup.map((slot) => (
              <button
                key={slot.key}
                onClick={slot.onSelect}
                className={`flex h-11 min-w-[138px] max-w-[170px] flex-1 items-center gap-2 border px-2.5 text-left ${
                  slot.selected ? 'border-[#e63218] bg-[#e63218]/5' : 'border-[#111110]/35 bg-[#f4f1ea] hover:bg-[#e6e1d5]'
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0 border border-[#111110]" style={{ backgroundColor: slot.color }} />
                <span className="min-w-0">
                  <span className="font-mono-tech block text-[10px] font-bold">{slot.label}</span>
                  <span className="block truncate text-[10px] font-semibold text-[#57534c]">{PEN_MAP[slot.penId].name}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Pen carousel — name, colour stripe, price only */}
        <div className="border-b border-[#111110]">
          <div className="flex items-center justify-between bg-[#111110] px-3 py-1 font-mono-tech text-[9px] font-bold tracking-[0.16em] text-[#f4f1ea]">
            <span>PENS // 08 MODELS</span>
          </div>
          <div className="thin-scroll touch-scroll-x flex snap-x snap-mandatory gap-1.5 overflow-x-auto p-1.5">
            {PEN_SPECS.map((pen) => {
              const selected = pen.id === selectedPenId;
              return (
                <button
                  key={pen.id}
                  onClick={() => {
                    if (isParty) onSetPartyPen(partySlot, pen.id);
                    else onSelectPen(pen.id);
                  }}
                  aria-pressed={selected}
                  className={`relative flex h-[58px] min-w-[128px] snap-start flex-col justify-between overflow-hidden border px-2.5 py-2 text-left ${
                    selected ? 'border-[#e63218] bg-[#e63218]/5' : 'border-[#111110]/35 bg-[#f4f1ea] hover:bg-[#e6e1d5]'
                  }`}
                >
                  <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: pen.accentColor }} />
                  <span className="font-display truncate pr-2 text-base font-extrabold leading-none">{pen.name}</span>
                  <span className="font-mono-tech self-end text-[10px] font-bold text-[#57534c]">{pen.priceTag}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pinned action bar */}
        <div className="flex min-h-[54px] items-center justify-between gap-3 px-2.5 py-1.5 sm:px-3">
          <div className="font-mono-tech min-w-0 text-[9px] font-bold leading-snug tracking-wider text-[#57534c]">
            <span className="hidden sm:inline">READY // {settingsSummary}</span>
          </div>
          <button
            onClick={onStart}
            className="brutal-btn font-display flex h-11 min-w-[170px] shrink-0 cursor-pointer items-center justify-center gap-2 bg-[#e63218] px-6 text-xl font-black tracking-wide text-[#f4f1ea] sm:min-w-[210px]"
          >
            {startLabel}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

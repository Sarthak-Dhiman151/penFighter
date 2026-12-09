import { ArenaSpec, GameMode, TableScale } from './types';

export const TABLE_SCALE_LABELS: Record<TableScale, string> = {
  auto: 'AUTO',
  compact: 'COMPACT',
  standard: 'STANDARD',
  grand: 'GRAND',
};

/** Auto table size grows with the number of pens so 8-player brawls still have room. */
export function autoTableScale(playerCount: number): number {
  const n = Math.max(2, Math.min(8, playerCount));
  return 0.86 + (n - 2) * 0.075;
}

export function resolveTableScale(
  scale: TableScale,
  playerCount: number,
  mode: GameMode
): number {
  if (scale === 'compact') return 0.78;
  if (scale === 'standard') return 1;
  if (scale === 'grand') return 1.26;
  return mode === 'party' ? autoTableScale(playerCount) : 1;
}

/** Scales the desk, its props and their positions so the arena stays physically consistent. */
export function resolveArena(arena: ArenaSpec, scale: number): ArenaSpec {
  if (Math.abs(scale - 1) < 0.001) return arena;
  const s = Math.max(0.7, Math.min(1.4, scale));
  return {
    ...arena,
    width: Number((arena.width * s).toFixed(3)),
    depth: Number((arena.depth * s).toFixed(3)),
    obstacles: arena.obstacles.map((o) => ({
      ...o,
      x: Number((o.x * s).toFixed(3)),
      z: Number((o.z * s).toFixed(3)),
      width: Number((o.width * Math.sqrt(s)).toFixed(3)),
      depth: Number((o.depth * Math.sqrt(s)).toFixed(3)),
    })),
    // free-form metadata fields carried through unchanged
    ...(('baseWidth' in arena ? { baseWidth: arena.width } : {}) as object),
  };
}

export interface PartySpawn {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Places pens evenly around an ellipse facing the centre, offset by half a step so
 * they never land on the eraser/ruler props at the cardinal points.
 */
export function computePartySpawns(
  arena: ArenaSpec,
  count: number
): PartySpawn[] {
  const n = Math.max(2, Math.min(8, count));
  const rx = Math.min(arena.width * 0.5 - 3.2, arena.width * 0.34);
  const rz = Math.min(arena.depth * 0.5 - 2.6, arena.depth * 0.31);
  const spawns: PartySpawn[] = [];
  for (let i = 0; i < n; i++) {
    const angle = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
    const x = Math.cos(angle) * rx;
    const z = Math.sin(angle) * rz;
    // Pen local +X points at the centre of the desk
    const yaw = Math.atan2(-z, -x);
    spawns.push({ x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), yaw });
  }
  return spawns;
}

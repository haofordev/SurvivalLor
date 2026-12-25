/**
 * Feats: per-character counters used by evolution requirements (FeatId, EvolveNeeds.feat in shared/class;
 * checked by C2S evolve).
 *
 * Feats are counted per character (Player.feats, saved, sent only to the owner as SelfState.feats):
 * - deepestFloor: deepest dungeon floor stood on (feat tick);
 * - trees / ores: trees felled, stone and ore nodes broken by this player's last hit (players.ts gather → featAdd);
 * - repairs: buildings (buildings.ts) and settlement fixtures (npcAi.ts) repaired; elites: elites and champions killed (trial.ts);
 * - fogBloodMoon: Blood Moon nights survived to dawn (alive at dawn, no death that night) after ≥ FOG_BLOOD_MOON_SEC
 *   outside every claim that night (build mode 2026-12-18: no fog any more; feat tick, runtime seconds, so leaving
 *   the game during the night loses them; never counted on a dungeon floor);
 * - walked: tiles walked in the open world (feat tick: distance between ticks; jumps over WALK_JUMP_MAX tiles, i.e.
 *   respawn / gate teleports, do not count);
 * - biomes: distinct home regions (forest / rocky / meadow, monsterai.ts biomeAt within BIOME_RADIUS) stood in;
 *   which ones is the saved bitmask Player.featBiomes.
 */
import { onSurface } from './monsters';
import {
  FEAT_IDS,
  FOG_BLOOD_MOON_SEC,
  insideAnyClaim,
  isNight,
  type BiomeId,
  type FeatId,
  type Feats,
} from '../../shared/index';
import type { Game } from './game';
import { onDungeonFloor } from './rooms';
import { biomeAt } from './monsterai';
import type { Player } from './players';
import { announceReady, trialAdd } from './trial';

/** Seconds between home-region checks of one player (biomes feat). */
export const FEAT_CHECK_SEC = 1;
/** A position change bigger than this between two ticks is a teleport, not a walk. */
export const WALK_JUMP_MAX = 3;
/** Home region radius for the biomes feat (same as the monster ecology). */
export const BIOME_RADIUS = 22;
const BIOME_BITS: Record<BiomeId, number> = { forest: 1, rocky: 2, meadow: 4 };

/** Runtime feat state (not saved). */
/** Tiles walked for one 'travel' deed. */
const GOD_TRAVEL_TILES = 100;

interface FeatRuntime {
  lastX: number;
  lastY: number;
  /** Was in the open world on the last tick (a zone change resets the walk origin). */
  world: boolean;
  /** Fractional tiles walked not yet added to feats.walked. */
  walkAcc: number;
  /** Tiles walked towards the next 'travel' deed (gods.ts). */
  godAcc?: number;
  /** Seconds in the night fog during the Blood Moon night of day `fogDay` (−1 = none). */
  fogSec: number;
  fogDay: number;
  /** simTime of the next home-region check. */
  nextCheck: number;
}
const runtime = new WeakMap<Player, FeatRuntime>();

function rt(p: Player): FeatRuntime {
  let r = runtime.get(p);
  if (!r) {
    r = { lastX: p.x, lastY: p.y, world: !p.dungeon, walkAcc: 0, fogSec: 0, fogDay: -1, nextCheck: -1e9 };
    runtime.set(p, r);
  }
  return r;
}

/** Cleans saved feats: known ids, finite non-negative integers. */
export function sanitizeFeats(v: unknown): Feats {
  const out: Feats = {};
  if (!v || typeof v !== 'object') return out;
  for (const id of FEAT_IDS) {
    const n = Math.floor(Number((v as Record<string, unknown>)[id]));
    if (Number.isFinite(n) && n > 0) out[id] = n;
  }
  return out;
}

/** Cleans the saved biome bitmask (3 bits). */
export function sanitizeBiomeMask(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n & 7 : 0;
}

function bitCount(n: number): number {
  let c = 0;
  for (let x = n; x; x >>= 1) c += x & 1;
  return c;
}

/** Adds `n` to a counting feat. */
export function featAdd(p: Player, id: FeatId, n: number): void {
  if (!(n > 0)) return;
  p.feats[id] = (p.feats[id] ?? 0) + n;
}

/** Raises a "max" feat (deepestFloor) to at least `n`. */
export function featMax(p: Player, id: FeatId, n: number): void {
  if ((p.feats[id] ?? 0) < n) p.feats[id] = n;
}

/** Marks biome `b` as visited (the biomes feat is the number of distinct ones). */
export function featBiome(p: Player, b: BiomeId): void {
  p.featBiomes |= BIOME_BITS[b];
  p.feats.biomes = bitCount(p.featBiomes);
}

/** Per tick for every online player (players.ts updateVitals): walk, floor, biome, Blood Moon outside. */
export function tickFeats(game: Game, p: Player, dt: number): void {
  const r = rt(p);
  const w = game.world;
  const now = w.simTime;
  const inWorld = !p.dungeon;
  if (p.dungeon && onDungeonFloor(game, p)) {
    featMax(p, 'deepestFloor', p.dungeon.floor);
    trialAdd(game, p, 'floor', p.dungeon.floor);
  }
  if (!p.dead && inWorld && r.world) {
    const d = Math.hypot(p.x - r.lastX, p.y - r.lastY);
    if (d > 0 && d <= WALK_JUMP_MAX) {
      r.walkAcc += d;
      if (r.walkAcc >= 1) {
        const whole = Math.floor(r.walkAcc);
        featAdd(p, 'walked', whole);
        r.godAcc = (r.godAcc ?? 0) + whole;
        if (r.godAcc >= GOD_TRAVEL_TILES) {
          r.godAcc = 0;
          game.gods.deed(p, 'travel');
        }
        r.walkAcc -= whole;
      }
    }
  }
  r.lastX = p.x;
  r.lastY = p.y;
  r.world = inWorld;

  // Blood Moon outside: seconds outside every claim during a Blood Moon night; counted at the dawn after it if still alive.
  const night = isNight(w.t, game.dayFraction);
  if (p.dead) {
    r.fogSec = 0;
    r.fogDay = -1;
  } else if (night && game.blood.isBloodDay(w.day)) {
    if (r.fogDay !== w.day) {
      r.fogDay = w.day;
      r.fogSec = 0;
    }
    if (inWorld && onSurface(p) && !insideAnyClaim(w.byType('core'), p.x, p.y)) r.fogSec += dt;
  } else if (r.fogDay >= 0 && w.day > r.fogDay && !night) {
    if (r.fogSec >= FOG_BLOOD_MOON_SEC) featAdd(p, 'fogBloodMoon', 1);
    r.fogDay = -1;
    r.fogSec = 0;
  }

  if (now < r.nextCheck) return;
  r.nextCheck = now + FEAT_CHECK_SEC;
  announceReady(game, p);
  if (inWorld && !p.dead) {
    const b = biomeAt(game, p.x, p.y, BIOME_RADIUS);
    if (b !== 'wild') featBiome(p, b);
  }
}


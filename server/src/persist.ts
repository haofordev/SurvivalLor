/** world.json load / serialize, with fallback to the newest readable backup. */
import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './config';
import type { Game } from './game';
import { log, logError, warn } from './log';
import { generateMap, type GeneratedMap } from './mapgen';
import { migrate7, takeMigratedMap } from './migrate7';
import { playerFromSave, playerToSave, type Player, type PlayerSave } from './players';
import { fileStamp, listBackups, readTextSync } from './store';
import { World, type WorldSaveData } from './world';

/**
 * v8 (races and layers, 2026-12-23): the grid is WORLD_H tall, nodes are saved as changes against the generated ones (world.ts).
 * v7 (interiors, 2026-12-23): 5 × 4 houses with levels, hp, access and furniture in rooms, site buildings. Terrain is rebuilt from
 * the seed on load; only tile changes (bridge repairs) are saved as terrainMods.
 * Files before OLDEST_MIGRATED are kept as backups and a fresh world is generated (accounts live in accounts.json and are kept).
 * From OLDEST_MIGRATED on a file is brought up to date step by step: to change the format, raise WORLD_FILE_VERSION from n to n + 1
 * and add MIGRATIONS[n], which takes the parsed v n file and returns it as v n + 1.
 * A readable file that cannot be brought up to date (a step fails, or a newer server wrote it) is a MigrationError: the server does
 * not start and world.json stays as it is. A migrated world is copied to backups/pre-v<n>-*.json before its first save (index.ts).
 */
export const WORLD_FILE_VERSION = 8;
export const OLDEST_MIGRATED = 7;

type RawWorld = Record<string, unknown>;
export type Migrations = Record<number, (data: RawWorld) => RawWorld>;
export const MIGRATIONS: Migrations = { 7: migrate7 };

/** `data` of format `from` as format `to`: every step in order. Throws when a step is missing (the file is then kept, not replaced). */
export function migrateWorld(data: RawWorld, from: number, to = WORLD_FILE_VERSION, steps = MIGRATIONS): RawWorld {
  if (from > to) throw new Error(`save format v${from} is newer than this server (v${to})`);
  let out = data;
  for (let v = from; v < to; v++) {
    const step = steps[v];
    if (!step) throw new Error(`no migration from save format v${v}`);
    out = { ...step(out), version: v + 1 };
  }
  return out;
}

/** Saved state of the systems outside World (each system validates its own part). */
export interface WorldExtras {
  towns?: unknown;
  market?: unknown;
  boss?: unknown;
  bloodMoon?: unknown;
  /** Monster lairs (lairs.ts LairsSave). */
  lairs?: unknown;
  /** Atlas side quests (quests.ts) and repaired bridges (bridges.ts), agent N. */
  quests?: unknown;
  bridges?: unknown;
  sites?: unknown;
  treasures?: unknown;
  /** NPC trader stock (traders.ts), economy round (agent E). */
  traders?: unknown;
  /** NPC and fixture hp, settlement raids (npcAi.ts). */
  npcs?: unknown;
  /** Relations between the civilizations (diplomacy.ts). Missing = fresh. */
  diplomacy?: unknown;
  /** Fallen seals, the First Lamp (gods.ts). Missing = fresh. */
  gods?: unknown;
}

interface WorldFile extends WorldSaveData, WorldExtras {
  version: number;
  savedAt: string;
  players: Record<string, Partial<PlayerSave>>;
}

export interface LoadedWorld {
  world: World;
  players: Map<string, Player>;
  extras: WorldExtras;
  /** 'file' = world.json, 'backup' = a backup file, 'new' = freshly generated. */
  source: 'file' | 'backup' | 'new';
  /** The file it was read from. */
  file?: string;
  /** Save format version that was loaded (the current version for new worlds). */
  version: number;
  /** New worlds: the generated map (home sites, nests) for the systems to set up. */
  generated?: GeneratedMap;
  /** A world.json (or backup) in an older format was found and replaced by this new world: its version. */
  replacedVersion?: number;
}

/** Thrown by parseWorldFile for a readable file in a format too old to migrate (before OLDEST_MIGRATED). */
class OldFormatError extends Error {
  constructor(readonly version: number) {
    super(`save format v${version}`);
  }
}

/** A readable save that this server cannot bring up to date: starting anyway would overwrite it. */
export class MigrationError extends Error {
  constructor(
    readonly version: number,
    cause: unknown,
  ) {
    super(`world file v${version} could not be turned into v${WORLD_FILE_VERSION}: ${(cause as Error)?.message ?? cause}`, { cause });
  }
}

function newWorld(seed: number, replacedVersion?: number): LoadedWorld {
  const generated = generateMap(seed);
  const world = World.fromMap(seed, generated);
  return { world, players: new Map(), extras: {}, source: 'new', version: WORLD_FILE_VERSION, generated, replacedVersion };
}

export function parseWorldFile(text: string): Omit<LoadedWorld, 'source'> {
  const raw = JSON.parse(text) as RawWorld;
  if (!raw || typeof raw !== 'object') throw new Error('not an object');
  const fileVersion = typeof raw.version === 'number' ? raw.version : 1;
  if (fileVersion < OLDEST_MIGRATED) throw new OldFormatError(fileVersion);
  if (fileVersion === WORLD_FILE_VERSION) return readWorld(raw as unknown as WorldFile, fileVersion);
  try {
    return readWorld(migrateWorld(raw, fileVersion) as unknown as WorldFile, fileVersion);
  } catch (err) {
    throw new MigrationError(fileVersion, err);
  }
}

function readWorld(data: WorldFile, fileVersion: number): Omit<LoadedWorld, 'source'> {
  const world = World.fromSave(data, takeMigratedMap(data.seed, data.w, data.h) ?? generateMap(data.seed, data.w, data.h));
  const players = new Map<string, Player>();
  for (const [key, raw] of Object.entries(data.players ?? {})) {
    if (raw && typeof raw === 'object') players.set(key.toLowerCase(), playerFromSave(key.toLowerCase(), raw, world));
  }
  const extras: WorldExtras = {
    towns: data.towns,
    market: data.market,
    boss: data.boss,
    bloodMoon: data.bloodMoon,
    lairs: data.lairs,
    quests: data.quests,
    bridges: data.bridges,
    sites: data.sites,
    treasures: data.treasures,
    traders: data.traders,
    npcs: data.npcs,
    diplomacy: data.diplomacy,
    gods: data.gods,
  };
  return { world, players, extras, version: fileVersion };
}

export function loadWorld(seed: number): LoadedWorld {
  let text: string | undefined;
  try {
    text = readTextSync(PATHS.world);
  } catch (err) {
    logError(`Cannot read ${PATHS.world}:`, (err as Error).message);
    text = '';
  }
  if (text === undefined) {
    log(`No world.json found: generating a new world (seed ${seed})...`);
    return newWorld(seed);
  }

  try {
    return { ...parseWorldFile(text), source: 'file', file: PATHS.world };
  } catch (err) {
    if (err instanceof MigrationError) throw err;
    if (err instanceof OldFormatError) {
      // The caller keeps a copy of the old file (backups/pre-v<version>-*.json) before the new world is saved.
      warn(`world.json is in the old save format v${err.version}: it will be backed up and a NEW v${WORLD_FILE_VERSION} world generated (seed ${seed}). Accounts are kept.`);
      return newWorld(seed, err.version);
    }
    logError('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
    logError(`!!! world.json is corrupt (${(err as Error).message})`);
    logError('!!! Trying the newest backup instead.');
    logError('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
  }

  // Keep the broken file for inspection before it gets overwritten by the next save.
  const corruptCopy = path.join(path.dirname(PATHS.world), `world.corrupt-${fileStamp()}.json`);
  try {
    fs.copyFileSync(PATHS.world, corruptCopy);
    warn(`Copied the corrupt world.json to ${corruptCopy}`);
  } catch {
    /* ignore */
  }

  for (const file of listBackups(PATHS.backups)) {
    try {
      const backupText = readTextSync(file);
      if (!backupText) continue;
      const loaded = parseWorldFile(backupText);
      logError(`!!! Loaded the world from backup ${path.basename(file)}`);
      return { ...loaded, source: 'backup', file };
    } catch (err) {
      if (err instanceof MigrationError) throw err;
      if (err instanceof OldFormatError) {
        logError(`!!! Newest usable backup ${path.basename(file)} is in the old format v${err.version}: generating a NEW world.`);
        return newWorld(seed);
      }
      logError(`Backup ${path.basename(file)} is unusable too: ${(err as Error).message}`);
    }
  }
  logError('!!! No usable backup: generating a NEW world. The corrupt file was kept as ' + path.basename(corruptCopy));
  return newWorld(seed);
}

export function serializeWorld(game: Game): string {
  const out: WorldFile = {
    version: WORLD_FILE_VERSION,
    savedAt: new Date().toISOString(),
    ...game.world.toSave(),
    players: Object.fromEntries([...game.players].map(([key, p]) => [key, playerToSave(p)])),
    towns: game.towns.toSave(),
    market: game.market.toSave(),
    boss: game.boss.toSave(),
    bloodMoon: game.blood.toSave(),
    lairs: game.lairs.toSave(),
    quests: game.quests.toSave(),
    bridges: game.bridges.toSave(),
    sites: game.sites.toSave(),
    treasures: game.treasures.toSave(),
    traders: game.traders.toSave(),
    npcs: game.npcs.ai.toSave(),
    diplomacy: game.diplomacy.toSave(),
    gods: game.gods.toSave(),
  };
  return JSON.stringify(out);
}

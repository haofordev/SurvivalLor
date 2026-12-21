/** world.json load / serialize, with fallback to the newest readable backup. */
import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './config';
import type { Game } from './game';
import { log, logError, warn } from './log';
import { generateMap, type GeneratedMap } from './mapgen';
import { playerFromSave, playerToSave, type Player, type PlayerSave } from './players';
import { fileStamp, listBackups, readTextSync } from './store';
import { World, type WorldSaveData } from './world';

/**
 * v1: phase 1. v2: phase 2 (levels, talents, cores, towns, market, boss).
 * v3: house mode (home sites with biomes, houses, nests, story, innate talents, hidden treasures).
 * v4: atlas (384x384 world with regions, city, settlements, lairs). Terrain is rebuilt from the seed
 * on load; only tile changes (bridge repairs, opened doors) are saved as terrainMods.
 * Older files are NOT migrated: they are kept as backups and a fresh world is generated
 * (accounts live in accounts.json and are kept).
 */
export const WORLD_FILE_VERSION = 4;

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
  /** Save format version that was loaded (the current version for new worlds). */
  version: number;
  /** New worlds: the generated map (home sites, nests) for the systems to set up. */
  generated?: GeneratedMap;
  /** A world.json (or backup) in an older format was found and replaced by this new world: its version. */
  replacedVersion?: number;
}

/** Thrown by parseWorldFile for a readable file in an older format (before WORLD_FILE_VERSION). */
class OldFormatError extends Error {
  constructor(readonly version: number) {
    super(`save format v${version}`);
  }
}

function newWorld(seed: number, replacedVersion?: number): LoadedWorld {
  const generated = generateMap(seed);
  const world = World.fromMap(seed, generated);
  return { world, players: new Map(), extras: {}, source: 'new', version: WORLD_FILE_VERSION, generated, replacedVersion };
}

function parseWorldFile(text: string): Omit<LoadedWorld, 'source'> {
  const data = JSON.parse(text) as WorldFile;
  if (!data || typeof data !== 'object') throw new Error('not an object');
  const fileVersion = typeof data.version === 'number' ? data.version : 1;
  if (fileVersion < WORLD_FILE_VERSION) throw new OldFormatError(fileVersion);
  const world = World.fromSave(data, generateMap(data.seed, data.w, data.h));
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
    return { ...parseWorldFile(text), source: 'file' };
  } catch (err) {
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
      return { ...loaded, source: 'backup' };
    } catch (err) {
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
  };
  return JSON.stringify(out);
}

/** world.json load / serialize, with fallback to the newest readable backup. */
import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './config';
import type { Game } from './game';
import { log, logError, warn } from './log';
import { playerFromSave, playerToSave, type Player, type PlayerSave } from './players';
import { fileStamp, listBackups, readTextSync } from './store';
import { World, type WorldSaveData } from './world';

/**
 * v1: phase 1 (no levels, talents, cores, towns, market, boss).
 * v2: phase 2. Loading v1 fills defaults: level 1, no talents, building maxHp / paid = type defaults.
 */
export const WORLD_FILE_VERSION = 2;

/** Saved state of the phase-2 systems (each system validates its own part). */
export interface WorldExtras {
  towns?: unknown;
  market?: unknown;
  boss?: unknown;
  bloodMoon?: unknown;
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
}

function parseWorldFile(text: string): Omit<LoadedWorld, 'source'> {
  const data = JSON.parse(text) as WorldFile;
  if (!data || typeof data !== 'object') throw new Error('not an object');
  const world = World.fromSave(data);
  const players = new Map<string, Player>();
  for (const [key, raw] of Object.entries(data.players ?? {})) {
    if (raw && typeof raw === 'object') players.set(key.toLowerCase(), playerFromSave(key.toLowerCase(), raw, world));
  }
  const version = typeof data.version === 'number' ? data.version : 1;
  const extras: WorldExtras = { towns: data.towns, market: data.market, boss: data.boss, bloodMoon: data.bloodMoon };
  return { world, players, extras, version };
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
    return { world: World.generate(seed), players: new Map(), extras: {}, source: 'new', version: WORLD_FILE_VERSION };
  }

  try {
    return { ...parseWorldFile(text), source: 'file' };
  } catch (err) {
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
      logError(`Backup ${path.basename(file)} is unusable too: ${(err as Error).message}`);
    }
  }
  logError('!!! No usable backup: generating a NEW world. The corrupt file was kept as ' + path.basename(corruptCopy));
  return { world: World.generate(seed), players: new Map(), extras: {}, source: 'new', version: WORLD_FILE_VERSION };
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
  };
  return JSON.stringify(out);
}

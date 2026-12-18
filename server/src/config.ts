/** Paths, environment, and the editable config.json (day length, seed, Blood Moon...). */
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BLOOD_MOON_EVERY, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, isRegistrationMode, type RegistrationMode } from '../../shared/index';
import { readJsonSync, writeFileAtomic } from './store';

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

function parsePort(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : fallback;
}

export const PORT = parsePort(process.env.PORT, 3000);
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(REPO_ROOT, 'data'));
/** Built client to serve. CLIENT_DIST overrides it (tests serve a build in a temp folder). */
export const CLIENT_DIST = path.resolve(process.env.CLIENT_DIST || path.join(REPO_ROOT, 'client', 'dist'));

export const PATHS = {
  accounts: path.join(DATA_DIR, 'accounts.json'),
  config: path.join(DATA_DIR, 'config.json'),
  world: path.join(DATA_DIR, 'world.json'),
  backups: path.join(DATA_DIR, 'backups'),
  adminPassword: path.join(DATA_DIR, 'admin-password.txt'),
};

/** Lowercase letters and digits without look-alikes (no l/1, o/0). */
export const PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export function randomString(len: number, alphabet: string): string {
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[randomInt(alphabet.length)];
  return s;
}

export interface GameConfig {
  /** Close the world automatically when no admin is connected for 15 s. */
  autoClose: boolean;
  daySeconds: number;
  nightSeconds: number;
  /** Map seed, used only when a new world is generated. */
  seed: number;
  /** Every Nth day has a Blood Moon night (day % N === 0). 0 = never (admin can still force one). */
  bloodMoonEvery: number;
  /**
   * Lifecycle (agent T, 2026-12-18; shared/lifecycle.ts). Optional so in-memory test configs may omit them: a missing
   * `permadeath` counts as off there, while config.json gets the defaults written (permadeath true, registration open).
   * Read permadeath through permadeathOn (env PERMADEATH=0 / 1 overrides the file).
   */
  permadeath?: boolean;
  registration?: RegistrationMode;
}

/** Permadeath is on: env PERMADEATH ('0' / '1') wins over config.json (test servers turn it off without the file). */
export function permadeathOn(cfg: GameConfig): boolean {
  const env = process.env.PERMADEATH;
  if (env === '0' || env === 'false') return false;
  if (env === '1' || env === 'true') return true;
  return cfg.permadeath === true;
}

export function registrationMode(cfg: GameConfig): RegistrationMode {
  return cfg.registration ?? 'open';
}

/** Loads config.json, filling in anything missing. `changed` = must be written back. */
export function loadGameConfig(): { cfg: GameConfig; changed: boolean } {
  let raw: Partial<Record<keyof GameConfig, unknown>>;
  try {
    raw = readJsonSync<Partial<Record<keyof GameConfig, unknown>>>(PATHS.config) ?? {};
  } catch (err) {
    throw new Error(`Cannot read ${PATHS.config}: ${(err as Error).message}. Fix or delete the file.`);
  }
  let changed = false;
  const pick = <T>(ok: boolean, value: T, fallback: () => T): T => {
    if (ok) return value;
    changed = true;
    return fallback();
  };
  const isSeconds = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 10;
  const cfg: GameConfig = {
    autoClose: pick(typeof raw.autoClose === 'boolean', raw.autoClose as boolean, () => false),
    daySeconds: pick(isSeconds(raw.daySeconds), raw.daySeconds as number, () => DEFAULT_DAY_SECONDS),
    nightSeconds: pick(isSeconds(raw.nightSeconds), raw.nightSeconds as number, () => DEFAULT_NIGHT_SECONDS),
    seed: pick(Number.isInteger(raw.seed), raw.seed as number, () => randomInt(1, 2 ** 31 - 1)),
    bloodMoonEvery: pick(
      Number.isInteger(raw.bloodMoonEvery) && (raw.bloodMoonEvery as number) >= 0,
      raw.bloodMoonEvery as number,
      () => DEFAULT_BLOOD_MOON_EVERY,
    ),
    permadeath: pick(typeof raw.permadeath === 'boolean', raw.permadeath as boolean, () => true),
    registration: pick(isRegistrationMode(raw.registration), raw.registration as RegistrationMode, () => 'open' as RegistrationMode),
  };
  return { cfg, changed };
}

export function saveGameConfig(cfg: GameConfig): Promise<void> {
  return writeFileAtomic(PATHS.config, JSON.stringify(cfg, null, 2) + '\n');
}

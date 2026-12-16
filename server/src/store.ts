/**
 * File persistence: atomic JSON writes (tmp + rename) and world backups.
 *
 * The repo may live inside OneDrive, which briefly locks files while syncing.
 * Lock errors (EPERM / EBUSY / EACCES) are retried with backoff; if the rename
 * still fails we fall back to writing the target file directly.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { warn } from './log';

const LOCK_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RETRIES = 5;

function isLockError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return !!code && LOCK_CODES.has(code);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!isLockError(err) || attempt >= RETRIES) throw err;
      await sleep(40 * 2 ** attempt);
    }
  }
}

// One write queue per target file, so overlapping saves never interleave.
const queues = new Map<string, Promise<void>>();
let tmpSeq = 0;

export function writeFileAtomic(file: string, data: string): Promise<void> {
  const prev = queues.get(file) ?? Promise.resolve();
  const job = prev.catch(() => undefined).then(() => writeNow(file, data));
  queues.set(file, job);
  const cleanup = () => {
    if (queues.get(file) === job) queues.delete(file);
  };
  job.then(cleanup, cleanup);
  return job;
}

/** Waits for every queued write to finish (used on shutdown). */
export async function flushWrites(): Promise<void> {
  await Promise.allSettled([...queues.values()]);
}

async function writeNow(file: string, data: string): Promise<void> {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${++tmpSeq}.tmp`;
  try {
    await withRetry(() => fsp.writeFile(tmp, data, 'utf8'));
    await withRetry(() => fsp.rename(tmp, file));
    return;
  } catch (err) {
    if (!isLockError(err)) {
      await fsp.rm(tmp, { force: true }).catch(() => undefined);
      throw err;
    }
    warn(`${path.basename(file)} is locked (${(err as NodeJS.ErrnoException).code}), writing it directly`);
  }
  await withRetry(() => fsp.writeFile(file, data, 'utf8'));
  await fsp.rm(tmp, { force: true }).catch(() => undefined);
}

/** Reads a text file; undefined if it does not exist. Retries briefly on lock errors. */
export function readTextSync(file: string): string | undefined {
  for (let attempt = 0; ; attempt++) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // strip BOM (Notepad)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      if (!isLockError(err) || attempt >= RETRIES) throw err;
      sleepSync(40 * 2 ** attempt);
    }
  }
}

/** Parses a JSON file; undefined if missing, throws if unreadable or malformed. */
export function readJsonSync<T>(file: string): T | undefined {
  const text = readTextSync(file);
  return text === undefined ? undefined : (JSON.parse(text) as T);
}

// ---------------------------------------------------------------- Backups

const BACKUP_RE = /^world-\d{8}-\d{6}-\d{3}\.json$/;

function backupStamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-` +
    `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`
  );
}

/** Writes data as a new backup and prunes all but the newest `keep`. Returns the file name. */
export async function writeBackup(dir: string, data: string, keep: number): Promise<string> {
  await fsp.mkdir(dir, { recursive: true });
  const name = `world-${backupStamp()}.json`;
  await writeFileAtomic(path.join(dir, name), data);
  const files = (await fsp.readdir(dir)).filter((f) => BACKUP_RE.test(f)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - keep))) {
    await fsp.rm(path.join(dir, f), { force: true }).catch(() => undefined);
  }
  return name;
}

/** Backup files, newest first (absolute paths). */
export function listBackups(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => BACKUP_RE.test(f))
      .sort()
      .reverse()
      .map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}

export function fileStamp(): string {
  return backupStamp();
}

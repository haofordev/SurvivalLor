/**
 * MySQL connection (accounts table, 2026-12-18). Turned on by DB_HOST / DB_NAME in the environment: `npm start` and
 * `npm run dev` load server/.env (see server/.env.example); tests start the server without it and stay on JSON files.
 *
 *   DB_HOST (default 127.0.0.1), DB_PORT (3306), DB_USER, DB_PASSWORD, DB_NAME (wood_survival)
 *
 * The server creates its tables (CREATE TABLE IF NOT EXISTS); the database and the MySQL user must exist.
 * If DB_* is set but MySQL cannot be reached, the server refuses to start (it never falls back to the JSON files,
 * which would bring back old accounts or create a second admin).
 */
import mysql, { type Pool } from 'mysql2/promise';

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

/** DB settings from the environment; null = no database (JSON files in DATA_DIR, as before). */
export function dbConfigFromEnv(env: NodeJS.ProcessEnv = process.env): DbConfig | null {
  if (!env.DB_HOST && !env.DB_NAME) return null;
  const port = Number(env.DB_PORT || 3306);
  return {
    host: env.DB_HOST || '127.0.0.1',
    port: Number.isInteger(port) && port > 0 ? port : 3306,
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD ?? '',
    database: env.DB_NAME || 'wood_survival',
  };
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

/** Opens a connection pool and checks that the database answers. */
export async function openDb(cfg: DbConfig): Promise<Pool> {
  const pool = mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    connectionLimit: 4,
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
    // MySQL 8 (caching_sha2_password) sends its RSA key to log in without TLS: only safe when it never leaves this machine.
    allowPublicKeyRetrieval: LOOPBACK.has(cfg.host),
  });
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    await pool.end().catch(() => undefined);
    const e = err as { code?: string; message?: string };
    throw new Error(`Cannot connect to MySQL ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database} (${e.code ?? ''} ${e.message ?? err})`);
  }
  return pool;
}

export function describeDb(cfg: DbConfig): string {
  return `MySQL ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database}`;
}

/** Tiny timestamped console logger. */

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function log(...args: unknown[]): void {
  console.log(`[${stamp()}]`, ...args);
}

export function warn(...args: unknown[]): void {
  console.warn(`[${stamp()}] WARN`, ...args);
}

export function logError(...args: unknown[]): void {
  console.error(`[${stamp()}] ERROR`, ...args);
}

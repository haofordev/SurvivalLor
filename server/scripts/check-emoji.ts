/**
 * Fails when shared/, server/src or client/src use an emoji that Windows 10 cannot draw (it shows a box).
 * Windows 10's Segoe UI Emoji stops at Emoji 12.0: anything from Emoji 13 on (2020: 🪵 🪨 🪙 🫐 🫙 🪶 …) and the
 * newer ZWJ sequences (😮‍💨, 🧑‍🌾 …) are boxes there. User report 2026-12-18. Run: npm run check-emoji -w server
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIRS = ['shared', 'server/src', 'client/src'];

/** Emoji 12.0 code points inside the Symbols and Pictographs Extended-A block (U+1FA70–1FAFF): fine on Windows 10. */
const OK_EXT_A = new Set<number>([
  ...[0x1fa70, 0x1fa71, 0x1fa72, 0x1fa73],
  ...[0x1fa78, 0x1fa79, 0x1fa7a],
  ...[0x1fa80, 0x1fa81, 0x1fa82],
  ...[0x1fa90, 0x1fa91, 0x1fa92, 0x1fa93, 0x1fa94, 0x1fa95],
]);
/** Emoji 13+ code points outside that block. */
const NEW_OTHER = new Set<number>([
  0x1f6d6, 0x1f6d7, 0x1f6dc, 0x1f6dd, 0x1f6de, 0x1f6df, 0x1f6fb, 0x1f6fc, 0x1f7f0, 0x1f90c, 0x1f972, 0x1f977, 0x1f978, 0x1f979,
  0x1f9a3, 0x1f9a4, 0x1f9ab, 0x1f9ac, 0x1f9ad, 0x1f9cb, 0x1f9cc,
]);
/** ZWJ sequences that Windows 10 draws (older than Emoji 12.1). Others are reported. */
const ZWJ_OK = /^(👨|👩|👁️?|🏳️|🏴|❤️|👪|🧔|👮|🕵️|💂|👷|🧙|🧚|🧛|🧜|🧝|🧞|🧟|🙇|🤦|🤷|🙋|🙆|🙅|💁|🙎|🙍|💇|💆|🧖|🧗|🧘|🏃|🚶|🏄|🏊|🏋️|🚴|🚵|🤸|🤽|🤾|🤹|⛹️|🏌️|👯|🤼)/;

function bad(cp: number): boolean {
  if (cp >= 0x1fa70 && cp <= 0x1faff) return !OK_EXT_A.has(cp);
  return NEW_OTHER.has(cp);
}

const problems: string[] = [];
function scan(file: string): void {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const ch of line) {
      const cp = ch.codePointAt(0)!;
      if (bad(cp)) problems.push(`${path.relative(ROOT, file)}:${i + 1}  ${ch} U+${cp.toString(16).toUpperCase()}`);
    }
    for (const m of line.matchAll(/[^\s'"`,;:()[\]{}]*\u200d[^\s'"`,;:()[\]{}]*/gu)) {
      if (!ZWJ_OK.test(m[0])) problems.push(`${path.relative(ROOT, file)}:${i + 1}  ${m[0]} (ZWJ sequence)`);
    }
  });
}
function walk(dir: string): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules' && e.name !== 'dist') walk(p);
    } else if (/\.(ts|css|html)$/.test(e.name)) scan(p);
  }
}
for (const d of DIRS) walk(path.join(ROOT, d));
if (problems.length) {
  console.log(`check-emoji: ${problems.length} emoji Windows 10 cannot draw (use an Emoji ≤ 12.0 one instead):`);
  for (const p of problems) console.log('  ' + p);
  process.exit(1);
}
console.log('check-emoji: OK (every emoji draws on Windows 10)');

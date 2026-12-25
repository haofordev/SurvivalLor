/**
 * node render.mjs models/human_f.json [stance…]
 * Renders the model of a figure description into client/src/figures/<name>/ (docs/FIGURES.md).
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { chrome } from './chrome.mjs';
import { JOBS } from './jobs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [descFile, ...only] = process.argv.slice(2);
if (!descFile) throw new Error('usage: node render.mjs models/<figure>.json [stance…]');
const desc = JSON.parse(fs.readFileSync(descFile, 'utf8'));
// the body's own file first, then the files that only bring more hair or clothes
const parts = [{ model: desc.model, layers: desc.layers }, ...(desc.parts ?? [])].map((p, i) => ({ ...p, extra: i > 0, file: path.resolve(path.dirname(descFile), p.model) }));
for (const p of parts) if (!fs.existsSync(p.file)) throw new Error('missing model: ' + p.file);
const out = process.env.OUT ?? path.join(here, '../../client/src/figures', desc.name);
fs.mkdirSync(out, { recursive: true });
const PPU = desc.ppu ?? 132;
const cfg = { height: 1.25, head: 1.2, hands: 1.2, ...desc.rig, mask: desc.mask };
const b = await build({ entryPoints: [path.join(here, 'rig.ts')], bundle: true, write: false, format: 'iife', nodePaths: [path.join(here, 'node_modules')], define: { 'import.meta.glob': '__glob', 'import.meta.env': '{}' }, loader: { '.css': 'empty' }, logLevel: 'error' });
const files = { '/': Buffer.from('<meta charset=utf8><body><script>window.__glob=()=>({})</script><script src="/r.js"></script>'), '/r.js': Buffer.from(b.outputFiles[0].contents), ...Object.fromEntries(parts.map((p, i) => ['/m' + i, p.file])) };
const jobs = JOBS.filter((j) => !only.length || only.includes(j.name));
const metaFile = path.join(out, 'figure.json');
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : { sheets: {}, marks: {} };
Object.assign(meta, { v: 1, race: desc.race, body: desc.body, ppu: PPU, layers: parts.flatMap((p) => Object.keys(p.layers)), placeholder: !!desc.placeholder });
const sums = {};
const t0 = Date.now();
let bytes = 0;
const png = (u) => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64');
const queue = parts.flatMap((_, i) => jobs.map((j) => ({ part: i, ...j })));
const total = queue.length;
async function worker() {
  let part = -1;
  let c;
  try {
    for (let j; (j = queue.shift()); ) {
      if (j.part !== part) {
        // one page holds one model
        await c?.close();
        c = await chrome(files);
        part = j.part;
        const p = parts[part];
        const mats = await c.ev(`rig.load('/m${part}', ${JSON.stringify({ ...cfg, layers: p.layers, extra: p.extra })})`);
        if (j.name === jobs[0].name) console.log(p.model, 'materials:', mats.filter((m) => !m.includes('(Outline)')).join(', '));
      }
      const r = await c.ev(`rig.bake(${JSON.stringify({ shield: false, ...j })}, ${PPU})`);
      if (!j.part) meta.marks[j.name] = r.marks;
      for (const [l, s] of Object.entries(r.layers)) {
        const base = `${l}-${j.name}`;
        const col = await sharp(png(s.color)).webp({ quality: 82, alphaQuality: 85, effort: 5 }).toBuffer();
        // depth in red, colour group in green: exact, so without loss
        const dat = await sharp(png(s.data)).webp({ lossless: true, effort: 5 }).toBuffer();
        fs.writeFileSync(path.join(out, base + '.c.webp'), col);
        fs.writeFileSync(path.join(out, base + '.d.webp'), dat);
        bytes += col.length + dat.length;
        meta.sheets[base] = s.cells;
        s.sums.forEach((x, g) => x.forEach((v, i) => ((sums[g] ??= [0, 0, 0, 0])[i] += v)));
      }
      console.log(`${total - queue.length}/${total} ${j.name} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  } finally {
    await c?.close();
  }
}
await Promise.all(Array.from({ length: Math.min(3, total) }, worker));
if (!only.length || !meta.base) meta.base = Object.fromEntries(Object.entries(sums).filter(([, s]) => s[3]).map(([g, s]) => [g, s.slice(0, 3).map((v) => Math.round(v / s[3]))]));
fs.writeFileSync(metaFile, JSON.stringify(meta));
console.log(`${(bytes / 1e6).toFixed(1)} MB of pictures, ${(fs.statSync(metaFile).size / 1e3).toFixed(0)} KB description, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(0);

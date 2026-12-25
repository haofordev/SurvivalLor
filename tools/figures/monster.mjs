/**
 * node monster.mjs models/zombie.json            renders the monster into client/src/figures/monsters/<name>.webp + .json
 * node monster.mjs models/zombie.json look o.jpg '[["idle",0,2],…]' [pixels per tile] [columns]     only looks at poses
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { chrome } from './chrome.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [descFile, mode, file, list, ppu, cols] = process.argv.slice(2);
if (!descFile) throw new Error('usage: node monster.mjs models/<monster>.json');
const desc = JSON.parse(fs.readFileSync(descFile, 'utf8'));
const model = path.resolve(path.dirname(descFile), process.env.MODEL ?? desc.model);
if (!fs.existsSync(model)) throw new Error('missing model: ' + model);
const b = await build({ entryPoints: [path.join(here, 'monster.ts')], bundle: true, write: false, format: 'iife', nodePaths: [path.join(here, 'node_modules')], logLevel: 'error' });
const c = await chrome({ '/': Buffer.from('<meta charset=utf8><body><script src="/r.js"></script>'), '/r.js': Buffer.from(b.outputFiles[0].contents), '/m0': model });
const png = (u) => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64');
try {
  console.log(await c.ev(`rig.load('/m0', ${JSON.stringify(desc)})`));
  if (mode === 'look') {
    const r = await c.ev(`rig.look(${list}, ${ppu ?? 132}, ${cols ?? 6})`);
    await sharp(png(r.url)).modulate({ saturation: 1.45, brightness: 1.06 }).jpeg({ quality: 90 }).toFile(file);
  } else {
    const r = await c.ev(`rig.bake(${desc.ppu ?? 132})`);
    const out = process.env.OUT ?? path.join(here, '../../client/src/figures/monsters');
    fs.mkdirSync(out, { recursive: true });
    const i = await sharp(png(r.url)).modulate({ saturation: 1.45, brightness: 1.06 }).webp({ quality: 84, alphaQuality: 88, effort: 6 }).toFile(path.join(out, desc.name + '.webp'));
    fs.writeFileSync(path.join(out, desc.name + '.json'), JSON.stringify(r.sheet));
    console.log(`${i.width} × ${i.height}, ${(i.size / 1e6).toFixed(2)} MB`);
  }
} finally {
  await c.close();
}
process.exit(0);

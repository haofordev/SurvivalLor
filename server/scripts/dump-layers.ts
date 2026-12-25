/** Checks and dumps the layered world: npx tsx scripts/dump-layers.ts <out dir> [seed]. Writes terrain.bin (MAP_W × WORLD_H bytes) and places.json. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { generateMap } from '../src/mapgen';

const [out, seedArg] = process.argv.slice(2);
if (!out) throw new Error('usage: dump-layers.ts <out dir> [seed]');
const t0 = Date.now();
const m = generateMap(Number(seedArg ?? 1));
console.log(`${m.w} x ${m.h} in ${Date.now() - t0} ms, ${m.nodes.length} nodes, ${m.atlas.links.length} link ends, ${m.atlas.spots.length} spots`);
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/terrain.bin`, m.terrain);
writeFileSync(`${out}/places.json`, JSON.stringify({ w: m.w, h: m.h, locs: m.atlas.locations, links: m.atlas.links, spots: m.atlas.spots, nodes: m.nodes.filter((n) => n.y >= 768) }));

/** Architecture of the civilizations: one painter per ArchStyle. exteriors.ts calls drawArch for buildings with a style. */
import type { ArchStyle, SiteBuilding } from '../../../../../shared/index';
import type { ZonePaletteName } from '../../zonePalette';
import type { Kit } from '../exteriorKit';
import { ctxOf, type Ctx, type Tone } from './common';
import * as burrow from './burrow';
import * as coral from './coral';
import * as crypt from './crypt';
import * as crystal from './crystal';
import * as divine from './divine';
import * as dragonstone from './dragonstone';
import * as dwarfhall from './dwarfhall';
import * as gothic from './gothic';
import * as human from './human';
import * as infernal from './infernal';
import * as serpent from './serpent';
import * as treehouse from './treehouse';

interface Painter {
  TONE: Tone;
  draw: (c: Ctx) => void;
  /** Height of the picture above the ground, tiles. */
  HEIGHT: { palace: number; temple: number; arena: number; hall: number; home: number };
}
const STYLES: Partial<Record<ArchStyle, Painter>> = { treehouse, dwarfhall, gothic, crypt, human, coral, serpent, infernal, crystal, divine, dragonstone, burrow };

const HOMES = new Set<SiteBuilding['purpose']>(['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent']);
export const hasArch = (s: ArchStyle | undefined): s is ArchStyle => !!s && !!STYLES[s];

export function archTall(b: SiteBuilding): number {
  const h = STYLES[b.style!]!.HEIGHT;
  const p = b.purpose;
  return p === 'palace' ? h.palace : p === 'temple' ? h.temple : p === 'arena' ? h.arena : HOMES.has(p) ? h.home : h.hall;
}

export function drawArch(k: Kit, b: SiteBuilding, pal: ZonePaletteName): void {
  const p = STYLES[b.style!]!;
  k.lit = 0.8;
  p.draw(ctxOf(k, b, pal, p.TONE));
}

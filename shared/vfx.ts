/**
 * Skill effects as data (2026-12-25): how a spell travels to where it hurts, and which picture it wears.
 *
 * - The skill data names a colour family (`fx: SkillFx`) and may override parts of the effect (`vfx`). vfxOf fills in the rest from what
 *   the skill does, so a new skill has a visible effect without a line of drawing code. No skill id is ever tested.
 * - The SERVER uses `motion`, `speed` and `delay`: the damage lands when the picture arrives (cast.ts). The CLIENT draws `shape` with the
 *   colours, trail, impact, ground mark and sound of the family (client/src/game/vfx.ts). One fx message per spell event; particles are
 *   made by each client and never sent.
 *
 * Motions:
 *   bolt    flies from the hand to a monster (following it), along the aim, or to the aim point; hurts on arrival.
 *   lob     a bolt thrown in an arc, to a monster or the aim point.
 *   sky     falls onto the point: a warning ring for `delay`, then the blow.
 *   strike  a lightning stroke or a pillar of light from above, `delay` after the cast.
 *   arc     jumps from the caster to the first target like a chain, nearly at once.
 *   beam    the whole line at once.
 *   spikes  things break out of the ground one after another along the line, at `speed`.
 *   erupt   things break out of the ground in the area, `delay` after the ring shows.
 *   instant no travel: novas around the caster, blades, helping spells.
 */
import type { SkillFx, SkillTarget } from './class/types';

export type VfxMotion = 'bolt' | 'lob' | 'sky' | 'strike' | 'arc' | 'beam' | 'spikes' | 'erupt' | 'instant';
/** Picture of a flying thing. */
export type VfxShape = 'orb' | 'spear' | 'missile' | 'boulder' | 'comet' | 'thorn' | 'skull' | 'flame' | 'spark';

export interface VfxSpec {
  motion: VfxMotion;
  shape: VfxShape;
  /** Tiles per second (bolt, lob, spikes). */
  speed: number;
  /** Seconds from the cast to the blow (sky, strike, erupt). */
  delay: number;
  /** Size of the flying thing (1 = normal). */
  size: number;
}

/** What vfxOf looks at (a skill, or a weapon art). */
export interface VfxSource {
  target: SkillTarget;
  dmgType?: string;
  needs?: string | null;
  mult?: unknown;
  status?: unknown;
  range?: number;
  pierce?: unknown;
  chain?: unknown;
  zone?: unknown;
  summon?: unknown;
  trap?: unknown;
  kind?: string;
  fx?: SkillFx;
  vfx?: Partial<VfxSpec>;
}

const SHAPE: Partial<Record<SkillFx, VfxShape>> = {
  fire: 'orb', ice: 'spear', lightning: 'spark', earth: 'boulder', arcane: 'orb', star: 'missile', shadow: 'skull', poison: 'thorn', nature: 'thorn',
  demon: 'comet', holy: 'orb', spirit: 'comet', bone: 'spear', wind: 'missile', potion: 'orb', steel: 'missile', blood: 'comet', slash: 'missile', arrow: 'missile',
};

const has = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : !!v);

export function vfxOf(d: VfxSource): VfxSpec {
  const fx = d.fx ?? 'arcane';
  const out: VfxSpec = { motion: 'instant', shape: SHAPE[fx] ?? 'orb', speed: 14, delay: 0, size: 1 };
  const harms = has(d.mult) || !!d.status;
  if (d.dmgType === 'magic' && harms && !has(d.trap)) {
    if (d.target === 'enemy' && (d.range ?? 0) > 0) {
      if (fx === 'lightning') out.motion = has(d.chain) ? 'arc' : 'strike';
      else out.motion = fx === 'earth' ? 'lob' : 'bolt';
    } else if (d.target === 'direction') out.motion = fx === 'earth' ? 'spikes' : 'bolt';
    else if (d.target === 'point' && !has(d.zone) && !has(d.summon)) {
      if (fx === 'fire' || fx === 'arcane' || fx === 'star' || fx === 'potion' || fx === 'demon' || fx === 'shadow') out.motion = 'lob';
      else if (fx === 'lightning' || fx === 'holy') out.motion = 'strike';
      else out.motion = 'erupt';
    }
  }
  if (d.kind === 'ultimate') out.size = 1.5;
  if (d.vfx) Object.assign(out, d.vfx);
  if (d.vfx?.delay === undefined) out.delay = out.motion === 'sky' ? 0.55 : out.motion === 'strike' ? 0.15 : out.motion === 'erupt' ? 0.25 : out.motion === 'arc' ? 0.05 : 0;
  return out;
}

/** Colour family of a weapon's normal shots; staffs go through their three elements. */
export const WEAPON_SHOT_FX: Record<string, SkillFx> = { wand: 'arcane', holy_staff: 'holy', grimoire: 'shadow' };
export const STAFF_ELEMENTS: SkillFx[] = ['fire', 'ice', 'lightning'];

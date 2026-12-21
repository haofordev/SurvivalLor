/** Turns the compact SkillSpec data into the full per-rank tables the engine reads (class rework, phase 3). */
import type { Ranks, SkillSpec, SkillStatusIn } from './types';

const ROWS = 3;
type Grow = (base: number, i: number) => number;
/** Per rank: damage +18% a rank, cooldown −8%, durations +12%, areas +8%, counts and stamina flat. */
const UP: Grow = (b, i) => round(b * (1 + 0.18 * i));
const CD: Grow = (b, i) => round(b * (1 - 0.08 * i));
const DUR: Grow = (b, i) => round(b * (1 + 0.12 * i));
const AREA: Grow = (b, i) => round(b * (1 + 0.08 * i));
const FLAT: Grow = (b) => b;
function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}
/** A number becomes three rows by `g`; a table is kept (short ones repeat their last value). */
export function rows(v: Ranks | undefined, g: Grow): number[] | undefined {
  if (v === undefined) return undefined;
  if (typeof v === 'number') return Array.from({ length: ROWS }, (_, i) => g(v, i));
  return Array.from({ length: ROWS }, (_, i) => v[Math.min(i, v.length - 1)]);
}
export interface SkillStatus {
  id: SkillStatusIn['id'];
  dur: number[];
  power: number[];
}
function status(s: SkillStatusIn | undefined): SkillStatus | undefined {
  return s && { id: s.id, dur: rows(s.dur, DUR)!, power: rows(s.power, (b, i) => (b >= 1 ? b : UP(b, i)))! };
}

/** The engine's view: every Ranks field is a 3-row table. */
export type SkillDef = Omit<SkillSpec, 'cooldown' | 'stamina' | 'mult' | 'ammo' | 'radius' | 'pierce' | 'arrows' | 'heal' | 'restore' | 'dash' | 'status' | 'selfStatus' | 'hits' | 'chain' | 'zone' | 'shield' | 'leech' | 'hpCost' | 'empower' | 'summon' | 'needs' | 'range' | 'castMs'> & {
  needs: 'melee' | 'bow' | 'staff' | null;
  range: number;
  castMs: number;
  maxRank: number;
  cooldown: number[];
  stamina: number[];
  /** Empty = no damage. */
  mult: number[];
  ammo?: number[];
  radius?: number[];
  pierce?: number[];
  arrows?: number[];
  heal?: number[];
  restore?: number[];
  dash?: number[];
  hits?: number[];
  leech?: number[];
  hpCost?: number[];
  status?: SkillStatus;
  selfStatus?: SkillStatus;
  chain?: { n: number[]; range: number; falloff: number };
  zone?: { dur: number[]; every: number; follow?: boolean };
  shield?: { frac: number[]; sec: number };
  empower?: { mult: number[]; status?: SkillStatus };
  summon?: { unit: string; count: number[]; sec: number[] };
};

export function skill(s: SkillSpec): SkillDef {
  const out = {
    ...s,
    needs: s.needs ?? null,
    range: s.range ?? 0,
    castMs: s.castMs ?? (s.kind === 'ultimate' ? 600 : 350),
    maxRank: ROWS,
    cooldown: rows(s.cooldown, CD)!,
    stamina: rows(s.stamina, FLAT)!,
    mult: rows(s.mult, UP) ?? [],
    ammo: rows(s.ammo, FLAT),
    radius: rows(s.radius, AREA),
    pierce: rows(s.pierce, FLAT),
    arrows: rows(s.arrows, FLAT),
    heal: rows(s.heal, UP),
    restore: rows(s.restore, UP),
    dash: rows(s.dash, AREA),
    hits: rows(s.hits, FLAT),
    leech: rows(s.leech, UP),
    hpCost: rows(s.hpCost, FLAT),
    status: status(s.status),
    selfStatus: status(s.selfStatus),
    chain: s.chain && { ...s.chain, n: rows(s.chain.n, FLAT)! },
    zone: s.zone && { ...s.zone, dur: rows(s.zone.dur, DUR)! },
    shield: s.shield && { ...s.shield, frac: rows(s.shield.frac, UP)! },
    empower: s.empower && { mult: rows(s.empower.mult, UP)!, status: status(s.empower.status) },
    summon: s.summon && { unit: s.summon.unit, count: rows(s.summon.count, FLAT)!, sec: rows(s.summon.sec, DUR)! },
  } as SkillDef;
  for (const k of Object.keys(out) as (keyof SkillDef)[]) if (out[k] === undefined) delete out[k];
  return out;
}

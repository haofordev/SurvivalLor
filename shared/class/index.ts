/** Joins every class file: the one place the engine, the server and the client read classes, skills, minions and ascensions from. */
import archer from './archer';
import { ASCENSIONS } from './ascension';
import { skill, type SkillDef } from './build';
import type { ClassData } from './check';
import common from './common';
import healer from './healer';
import mage from './mage';
import rare from './rare';
import summoner from './summoner';
import warrior from './warrior';
import { STAGE_LEVEL, type AscensionDef, type ClassDefStage, type ClassId, type ClassSpec, type ClassStage, type EvolveNeeds, type LineId, type MinionKind, type MinionSpec, type SkillId } from './types';

export const CLASS_FILES: ClassData[] = [common, warrior, archer, mage, healer, summoner, rare];

function byId<T extends { id: string }>(lists: (T[] | undefined)[]): Record<string, T> {
  const out: Record<string, T> = Object.create(null) as Record<string, T>;
  for (const l of lists) for (const x of l ?? []) out[x.id] = x;
  return out;
}
export const CLASSES: Record<ClassId, ClassSpec> = byId(CLASS_FILES.map((f) => f.classes));
export const CLASS_IDS: ClassId[] = Object.keys(CLASSES);
export const SKILLS: Record<SkillId, SkillDef> = byId(CLASS_FILES.map((f) => f.skills.map(skill)));
export const SKILL_IDS: SkillId[] = Object.keys(SKILLS);
export const MINIONS: Record<MinionKind, MinionSpec> = byId(CLASS_FILES.map((f) => f.minions));
export const ASCENSION: Record<string, AscensionDef> = byId([ASCENSIONS]);
export const BASIC_CLASSES: ClassId[] = CLASS_IDS.filter((c) => CLASSES[c].stage === 1);

/** Classes a class can evolve into (disabled ones left out). */
export const NEXT_CLASSES: Record<ClassId, ClassId[]> = Object.fromEntries(
  CLASS_IDS.map((c) => [c, CLASS_IDS.filter((n) => CLASSES[n].from.includes(c) && CLASSES[n].enabled !== false)]),
);

// ---------------------------------------------------------------- requirements

/** General evolution scrolls, one per stage: found, sold, or written at the summoning altar. */
export type EvoScrollId = 'evo_2' | 'evo_3' | 'evo_4';
/** What every step asks for; ClassSpec.needs overrides keys. Stages 5–6 (and 4 outside the summoner line) are ascensions. */
export const STAGE_NEEDS: Record<ClassStage, EvolveNeeds> = {
  1: { level: STAGE_LEVEL[1], mastery: 0 },
  2: { level: STAGE_LEVEL[2], mastery: 3, scroll: 'evo_2', materials: { coin: 150 } },
  3: { level: STAGE_LEVEL[3], mastery: 7, scroll: 'evo_3', materials: { coin: 800, relic: 1 } },
  4: { level: STAGE_LEVEL[4], mastery: 12, scroll: 'evo_4', materials: { coin: 2500, relic: 3 }, trial: { kind: 'elite', n: 30 } },
  5: { level: STAGE_LEVEL[5], mastery: 16, materials: { coin: 6000, relic: 8 }, trial: { kind: 'boss', n: 10 } },
  6: { level: STAGE_LEVEL[6], mastery: 20, materials: { coin: 15000, relic: 15 }, trial: { kind: 'boss', n: 20 } },
};
/** Requirements of evolving into a class. A class's own materials come on top of the stage's coins and relics (the larger wins). */
export function classNeeds(id: ClassId): EvolveNeeds {
  const c = CLASSES[id];
  const base = STAGE_NEEDS[c.stage];
  return { ...base, ...c.needs, materials: { ...base.materials, ...c.needs?.materials } };
}

// ---------------------------------------------------------------- walking a character's path

/**
 * A character stores its PATH: the classes taken, basic first ([] = survivor), and the ascensions taken. The current class is
 * the last one, the line for ascensions is the first one's.
 */
export type ClassPath = readonly ClassId[];
export function currentClass(path: ClassPath): ClassSpec | null {
  return CLASSES[path[path.length - 1]] ?? null;
}
export function pathLine(path: ClassPath): LineId | null {
  return CLASSES[path[0]]?.line ?? null;
}
/** Valid and connected (each class evolves from the one before). */
export function pathValid(path: ClassPath): boolean {
  return path.every((id, i) => !!CLASSES[id] && (i === 0 ? CLASSES[id].stage === 1 : CLASSES[id].from.includes(path[i - 1])));
}
/** Stage reached, ascensions included (0 = survivor). */
export function pathStage(path: ClassPath, ascensions: readonly string[]): ClassStage | 0 {
  const s = Math.max(currentClass(path)?.stage ?? 0, ...ascensions.map((a) => ASCENSION[a]?.stage ?? 0));
  return s as ClassStage | 0;
}
export type EvolveChoice = { kind: 'class'; id: ClassId } | { kind: 'ascension'; id: string };
/** Everything the next step offers: classes of the next stage (stages 1–4); without a regular one, the line's ascensions of that stage. */
export function nextChoices(path: ClassPath, ascensions: readonly string[]): EvolveChoice[] {
  const now = pathStage(path, ascensions);
  if (now === 6) return [];
  if (now === 0) return BASIC_CLASSES.map((id) => ({ kind: 'class', id }));
  const to = (now + 1) as ClassStage;
  const cur = currentClass(path)!;
  const classes: EvolveChoice[] = to <= 4 && cur.stage === now ? NEXT_CLASSES[cur.id].filter((n) => CLASSES[n].stage === (to as ClassDefStage)).map((id) => ({ kind: 'class', id })) : [];
  const line = pathLine(path)!;
  if (classes.some((c) => !CLASSES[c.id].rare)) return classes;
  return [...classes, ...ASCENSIONS.filter((a) => a.line === line && a.stage === to).map((a): EvolveChoice => ({ kind: 'ascension', id: a.id }))];
}
/** Every class reachable from here (the tree view greys the rest). */
export function reachable(path: ClassPath): Set<ClassId> {
  const out = new Set<ClassId>();
  const walk = (ids: ClassId[]): void => {
    for (const id of ids) if (!out.has(id)) walk((out.add(id), NEXT_CLASSES[id]));
  };
  const cur = currentClass(path);
  walk(cur ? NEXT_CLASSES[cur.id] : BASIC_CLASSES);
  return out;
}

export { ASCENSIONS };
export type { SkillDef } from './build';
export * from './types';
export * from './tune';

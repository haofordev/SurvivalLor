/** Consistency check of the class data (server/scripts/test-class-data.ts, and while writing a line file). Returns every problem in words. */
import { TIER_IDS } from '../tiers';
import { STATUSES } from '../status';
import type { AscensionDef, ClassSpec, MinionSpec, SkillSpec } from './types';

export interface ClassData {
  classes: ClassSpec[];
  skills: SkillSpec[];
  minions?: MinionSpec[];
}
const sum = (o: object): number => Object.values(o).reduce((n: number, v) => n + (v as number), 0);

export function checkClassData(parts: ClassData[], ascensions: AscensionDef[] = [], whole = true): string[] {
  const bad: string[] = [];
  const classes = new Map<string, ClassSpec>();
  const skills = new Map<string, SkillSpec>();
  const minions = new Map<string, MinionSpec>();
  for (const p of parts) {
    for (const c of p.classes) classes.has(c.id) ? bad.push(`class ${c.id} twice`) : classes.set(c.id, c);
    for (const s of p.skills) skills.has(s.id) ? bad.push(`skill ${s.id} twice`) : skills.set(s.id, s);
    for (const m of p.minions ?? []) minions.has(m.id) ? bad.push(`minion ${m.id} twice`) : minions.set(m.id, m);
  }
  const names = new Set<string>();
  const used = new Set<string>();
  const ancestors = (id: string, out = new Set<string>()): Set<string> => {
    for (const f of classes.get(id)?.from ?? []) if (!out.has(f)) ancestors(f, out.add(f));
    return out;
  };
  for (const c of classes.values()) {
    const at = `class ${c.id}:`;
    if (names.has(c.name)) bad.push(`${at} name "${c.name}" used twice`);
    names.add(c.name);
    if (!/^[a-z][a-z0-9_]*$/.test(c.id)) bad.push(`${at} bad id`);
    if (c.stage === 1 ? c.from.length : !c.from.length) bad.push(`${at} wrong parents for stage ${c.stage}`);
    for (const f of c.from) {
      const p = classes.get(f);
      if (!p) whole && bad.push(`${at} parent ${f} missing`);
      else if (p.stage !== c.stage - 1) bad.push(`${at} parent ${f} is stage ${p.stage}`);
      else if (p.line !== c.line && !c.rare && !p.rare) bad.push(`${at} parent ${f} of another line`);
    }
    if (c.stage === 2 && !c.resource) bad.push(`${at} stage 2 needs a resource`);
    if (c.resource && !Object.keys(c.resource.gain).length && !(c.resource.decay < 0)) bad.push(`${at} resource never fills`);
    const wantAttr = [0, 25, 4, 5, 6][c.stage];
    if (Math.abs(sum(c.attrs) - wantAttr) > 0.01) bad.push(`${at} attrs sum ${sum(c.attrs)}, want ${wantAttr}`);
    const wantGrow = [0, 2, 2.2, 2.4, 2.6][c.stage];
    if (Math.abs(sum(c.growth) - wantGrow) > 0.11) bad.push(`${at} growth sum ${sum(c.growth)}, want ${wantGrow}`);
    const n = c.skills.length;
    if (c.stage === 1 && (n < 4 || c.starts.length !== 4)) bad.push(`${at} basic class: 4 starting skills`);
    if (c.stage === 2 && n < 5) bad.push(`${at} ${n} skills, want ≥ 5`);
    if (c.stage >= 3 && n < 1) bad.push(`${at} no signature skill`);
    if (c.stage >= 3 && !(c.upgrades?.length ?? 0)) bad.push(`${at} no upgrades`);
    for (const s of c.starts) if (!c.skills.includes(s)) bad.push(`${at} start ${s} not in its skills`);
    if (!c.starts.length) bad.push(`${at} no starting skill`);
    for (const s of c.skills) {
      used.add(s);
      const d = skills.get(s);
      if (!d) bad.push(`${at} skill ${s} missing`);
      else if (d.tree !== c.id) bad.push(`${at} skill ${s} belongs to ${d.tree}`);
    }
    if (c.stage === 2 && skills.get(c.skills[n - 1])?.kind !== 'ultimate') bad.push(`${at} last skill is not an ultimate`);
    const line = ancestors(c.id);
    for (const u of c.upgrades ?? []) {
      const d = skills.get(u.skill);
      if (!d) whole && bad.push(`${at} upgrade of unknown ${u.skill}`);
      else if (d.tree !== 'common' && !line.has(d.tree)) bad.push(`${at} upgrades ${u.skill} of ${d.tree}, not an ancestor`);
    }
    if (c.strengths.length < 2 || c.weaknesses.length < 1 || !c.lore || !c.weapons.length) bad.push(`${at} strengths / weaknesses / lore / weapons incomplete`);
  }
  for (const s of skills.values()) {
    const at = `skill ${s.id}:`;
    if (!used.has(s.id) && s.tree !== 'common') bad.push(`${at} in no class`);
    if (!TIER_IDS.includes(s.tier)) bad.push(`${at} tier`);
    for (const st of [s.status, s.selfStatus, s.empower?.status]) if (st && !STATUSES[st.id]) bad.push(`${at} status ${st.id}`);
    if (s.summon && !minions.has(s.summon.unit) && whole) bad.push(`${at} unit ${s.summon.unit}`);
    if (s.target === 'point' && !(s.range && (s.radius || s.summon))) bad.push(`${at} point skill needs range and radius`);
    if ((s.target === 'around' || s.target === 'aura') && !s.radius) bad.push(`${at} needs radius`);
    if (s.target === 'direction' && !s.range) bad.push(`${at} needs range`);
    if (s.target === 'dash' && !s.dash) bad.push(`${at} needs dash`);
    if (s.target === 'minions' && !s.minion) bad.push(`${at} needs minion`);
    if (s.needs === 'bow' && s.mult && !s.ammo) bad.push(`${at} bow skill without ammo`);
    if (s.kind === 'passive' ? !s.passive : !(s.mult || s.heal || s.restore || s.status || s.selfStatus || s.shield || s.summon || s.minion || s.dash || s.empower || s.gain || s.cleanse)) bad.push(`${at} does nothing`);
    if (s.spend || s.gain) {
      const c = classes.get(s.tree);
      if (c && !c.resource && ![...ancestors(c.id)].some((a) => classes.get(a)?.resource)) bad.push(`${at} uses a resource its line does not have`);
    }
    if (/[\u{1FA70}-\u{1FAFF}\u{1F6D6}-\u{1F6D7}\u{1F6DC}-\u{1F6DF}\u{1F90C}\u{1F972}\u{1F977}-\u{1F978}\u{1F9A3}-\u{1F9A4}\u{1F9AB}-\u{1F9AD}\u{1F9CB}]/u.test(s.icon + s.desc)) bad.push(`${at} emoji newer than 12.0`);
  }
  for (const a of ascensions) if (![4, 5, 6].includes(a.stage)) bad.push(`ascension ${a.id} stage`);
  return bad;
}

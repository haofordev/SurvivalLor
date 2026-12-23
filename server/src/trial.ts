/**
 * Class trials (TrialDef; counters TrialCounts in shared/awakening.ts) and the small hints around the class tree. Every kind is counted
 * from the awakening / the last evolution on, so any next step can be compared. Who counts what: kills, crits, blocks, healing:
 * combat.ts / status.ts; kills of minions: minions.ts; boss and lair shares: boss.ts, dungeons.ts, events.ts, lairs.ts; dungeon floor:
 * feats.ts. The elites feat is counted here too (the same event).
 */
import { TRIAL_KINDS, TRIAL_TEXT, evolutionStatus, evolutionStatusOf, evolveNeeds, nextChoices, type TrialCounts, type TrialKind } from '../../shared/index';
import { choiceLabel, evolutionViewOf } from './evolution';
import { featAdd } from './feats';
import type { Game } from './game';
import type { Player } from './players';

/** Adds n to a counter of the trial (floor: keeps the highest). Safe to call for anyone at any time. */
export function trialAdd(game: Game, p: Player, kind: TrialKind, n = 1): void {
  if (!(n > 0)) return;
  if (kind === 'elite') featAdd(p, 'elites', n);
  if (!p.cls) return;
  const old = p.trial[kind] ?? 0;
  const now = kind === 'floor' ? Math.max(old, n) : old + n;
  if (now === old) return;
  p.trial[kind] = now;
  const s = game.sessionOf(p.key);
  if (!s) return;
  // The trial of a next step just got done: one small toast per amount.
  const done = new Map<number, string[]>();
  for (const c of nextChoices(p.line, p.asc)) {
    const t = evolveNeeds(c, p.rank).trial;
    if (!t || t.kind !== kind || old >= t.n || now < t.n || evolutionStatusOf(c, evolutionViewOf(p)).secret) continue;
    done.set(t.n, [...(done.get(t.n) ?? []), choiceLabel(c)]);
  }
  for (const [want, names] of done) game.toast(s, `${TRIAL_TEXT[kind].icon} Xong thử thách "${TRIAL_TEXT[kind].text(want)}": ${names.join(', ')}`);
}

/** Every counter full (admin fillTrial). */
export function fillTrial(p: Player): void {
  for (const k of TRIAL_KINDS) p.trial[k] = Math.max(p.trial[k] ?? 0, k === 'floor' ? 10 : 1_000_000);
}

/** Cleans saved counters. */
export function sanitizeTrial(v: unknown): TrialCounts {
  const out: TrialCounts = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of TRIAL_KINDS) {
    const n = Number((v as Record<string, unknown>)[k]);
    if (Number.isFinite(n) && n > 0) out[k] = n;
  }
  return out;
}

/** Steps already announced as ready, per character and path length (so each new step is announced again). */
const announced = new WeakMap<Player, { at: number; ids: Set<string> }>();

/** Once a second per player (feats.ts): one toast when every need of a next step is met. */
export function announceReady(game: Game, p: Player): void {
  if (!p.cls) return;
  const at = p.line.length + p.asc.length;
  let a = announced.get(p);
  if (!a || a.at !== at) announced.set(p, (a = { at, ids: new Set() }));
  const s = game.sessionOf(p.key);
  if (!s) return;
  const names: string[] = [];
  for (const st of evolutionStatus(evolutionViewOf(p))) {
    if (!st.ok || a.ids.has(st.choice.id)) continue;
    a.ids.add(st.choice.id);
    names.push(choiceLabel(st.choice));
  }
  if (names.length) game.toast(s, `🌟 Đã đủ điều kiện tiến hóa: ${names.join(', ')}. Mở bảng Nhân vật ([[character]])`);
}

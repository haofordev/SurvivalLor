/** Remote entities (other players, monsters) rendered ~100 ms in the past from buffered snapshots. */
import type { MinionState, MonsterState, PlayerState, SkillId } from '../../../shared/index';
import type { NpcFigure } from './npcs';

export const INTERP_DELAY_MS = 100;
/** A jump longer than this between snapshots is a teleport (respawn): no interpolation. */
const TELEPORT_DIST = 4;

interface Sample {
  t: number;
  x: number;
  y: number;
  a: number;
}

export interface Pose {
  x: number;
  y: number;
  a: number;
}

export function lerpAngle(a: number, b: number, f: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * f;
}

export class Interp {
  private readonly s: Sample[] = [];

  push(t: number, x: number, y: number, a: number): void {
    const last = this.s[this.s.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) > TELEPORT_DIST) this.s.length = 0;
    this.s.push({ t, x, y, a });
    if (this.s.length > 30) this.s.shift();
  }

  /** Newest known pose (closest to the server's present): used for range checks. */
  get latest(): Pose {
    return this.s[this.s.length - 1];
  }

  /** Writes the pose at render time `rt` into `out`. */
  sample(rt: number, out: Pose): void {
    const s = this.s;
    while (s.length > 2 && s[1].t <= rt) s.shift();
    const n = s.length;
    if (n === 0) return;
    let p: Sample;
    if (rt <= s[0].t || n === 1) p = s[0];
    else if (rt >= s[n - 1].t) p = s[n - 1];
    else {
      const a = s[0];
      const b = s[1];
      const f = (rt - a.t) / Math.max(1, b.t - a.t);
      out.x = a.x + (b.x - a.x) * f;
      out.y = a.y + (b.y - a.y) * f;
      out.a = lerpAngle(a.a, b.a, f);
      return;
    }
    out.x = p.x;
    out.y = p.y;
    out.a = p.a;
  }
}

export interface PlayerView extends Pose {
  id: string;
  state: PlayerState;
  /** performance.now() when the current swing animation started. */
  swingAt: number;
  /** performance.now() of the last hp loss (red flash). */
  flashAt: number;
  /** performance.now() when the current skill-cast animation started (PlayerState.castN changed), and which skill. */
  castAt: number;
  castSkill: SkillId | null;
  /** Smoothed ground speed in tiles / s (Game sets it every frame): idle / walk / run animation. */
  speed: number;
  /** performance.now() when the player was seen dead (death animation); -1e9 while alive. */
  deadAt: number;
  /** Own player holding a charge weapon: 0..1 (undefined = not charging). */
  charge?: number;
  /** Settlement NPC: profession outfit and action (game/npcs.ts). */
  npc?: NpcFigure;
}

export interface RemotePlayer extends PlayerView {
  interp: Interp;
}

export interface MonsterView extends Pose {
  id: string;
  state: MonsterState;
  flashAt: number;
  interp: Interp;
  /** Smoothed ground speed in tiles / s (Game sets it every frame). */
  speed: number;
  /** performance.now() when the last attack wind-up started (MonsterState.wind appeared). */
  windAt: number;
}

export function newRemotePlayer(p: PlayerState, now: number): RemotePlayer {
  const interp = new Interp();
  interp.push(now, p.x, p.y, p.a);
  return { id: p.id, x: p.x, y: p.y, a: p.a, state: p, swingAt: -1e9, flashAt: -1e9, castAt: -1e9, castSkill: null, speed: 0, deadAt: -1e9, interp };
}

export function newMonster(m: MonsterState, now: number): MonsterView {
  const interp = new Interp();
  interp.push(now, m.x, m.y, m.a);
  return { id: m.id, x: m.x, y: m.y, a: m.a, state: m, flashAt: -1e9, interp, speed: 0, windAt: -1e9 };
}

export interface MinionView extends Pose {
  id: string;
  state: MinionState;
  interp: Interp;
  /** Smoothed ground speed in tiles / s (Game sets it every frame). */
  speed: number;
  /** performance.now() of its first snapshot, last attack (MinionState.atk) and last hp loss. */
  bornAt: number;
  atkAt: number;
  flashAt: number;
}

/** Applies a snapshot's minions: new ones appear, missing ones go (their puff is an fx message). */
export function syncMinions(views: Map<string, MinionView>, list: readonly MinionState[] | undefined, now: number): void {
  const seen = new Set<string>();
  for (const m of list ?? []) {
    seen.add(m.id);
    let v = views.get(m.id);
    if (!v) views.set(m.id, (v = { id: m.id, x: m.x, y: m.y, a: m.a, state: m, interp: new Interp(), speed: 0, bornAt: now, atkAt: -1e9, flashAt: -1e9 }));
    if (m.atk !== v.state.atk) v.atkAt = now;
    if (m.hp < v.state.hp) v.flashAt = now;
    v.state = m;
    v.interp.push(now, m.x, m.y, m.a);
  }
  for (const id of views.keys()) if (!seen.has(id)) views.delete(id);
}

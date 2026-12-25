/**
 * People of a caravan or a border patrol (diplomacy.ts): bodies outside every settlement, shown to clients as normal NPCs (NpcState +
 * NpcLive) but without a home, a schedule or a relationship. A Band is one such group with the outlaws that attack it.
 *
 * Fights use shares of max hp instead of weapon numbers, so they last about as long at every level: without help the outlaws win slowly,
 * one player of the zone's level turns it. Nobody dies for good: at 0 hp a body lies down until the fight is over or a player treats it.
 */
import {
  FACTIONS,
  ITEMS,
  MONSTERS,
  NPC_HELP_ITEMS,
  NPC_HELP_RANGE,
  OUTLAWS,
  PLAYER_RADIUS,
  countItem,
  moveCircle,
  npcRoleDef,
  removeItem,
  type FactionId,
  type MonsterKind,
  type NpcAct,
  type NpcAiState,
  type NpcLive,
  type NpcRole,
  type NpcState,
  type OutlawId,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { damageMonster } from './combat';
import type { Game, Session } from './game';
import { attackRate } from './monsterai';
import { monsterRadius, type Monster } from './monsters';
import type { Player } from './players';
import { round2 } from './util';

/** A player this near makes a band real: bodies move, fight and are sent. Farther away only its numbers go on. */
export const LIVE_RANGE = 45;
/** Outlaws notice people of the band and players from this far, and never leave its middle farther than LEASH. */
const AGGRO = 14;
const LEASH = 20;
/** Shares of max hp per blow: a guard on an outlaw, an outlaw on a guard / on anyone else, a patrol on the rival patrol. */
const GUARD_HIT = 0.025;
const OUTLAW_HIT = 0.03;
const OUTLAW_HIT_SOFT = 0.05;
export const PATROL_HIT = 0.009;
const PATROL_REACH = 1.7;
const ACT_SEC = 0.45;
export const BODY_HP = 100;

export interface Body {
  id: string;
  site: NpcSite;
  /** Fights; the others stand back. */
  fighter: boolean;
  /** Its people. */
  side: FactionId;
  x: number;
  y: number;
  a: number;
  hp: number;
  act?: NpcAct;
  actUntil: number;
  nextAttack: number;
  state: NpcAiState;
}

export interface Band {
  id: string;
  bodies: Body[];
  /** Outlaws alive; the hp of all that were sent, and what players did to those already dead. */
  mobs: Set<Monster>;
  mobHp: number;
  damage: Map<string, number>;
  x: number;
  y: number;
  /** Somebody watches (LIVE_RANGE). */
  live: boolean;
  /** Extra damage and protection of a side (players standing with it). */
  boost?: (side: FactionId) => number;
  /** Divides what its people take (a skirmish lasts longer than an ambush). */
  tough?: number;
}

export function makeBody(id: string, loc: string, side: FactionId, role: NpcRole, name: string, fighter: boolean, look: number, i: number): Body {
  const race = FACTIONS[side].race;
  const site: NpcSite = {
    id, loc, name, role, x: 0, y: 0, a: 0, look: (look + i * 3) % 8, faction: side,
    g: (look + i) % 2 ? 'f' : 'm', ages: 'young', ...(race === 'human' ? {} : { race }),
  };
  return { id, site, fighter, side, x: 0, y: 0, a: 0, hp: BODY_HP, actUntil: 0, nextAttack: 0, state: 'PATROL' };
}

export const standing = (b: Body): boolean => b.hp > 0;

export function bodyState(b: Body): NpcState {
  return { ...b.site, x: round2(b.x), y: round2(b.y), a: round2(b.a) };
}

export function bodyLive(b: Body): NpcLive {
  const up = b.hp > 0;
  const act = up ? b.act : 'down';
  return {
    id: b.id, x: round2(b.x), y: round2(b.y), a: round2(b.a), st: up ? b.state : 'DEAD', ...(act ? { act } : {}),
    hp: Math.ceil(Math.max(0, b.hp)), maxHp: BODY_HP, ...(b.fighter && up ? { held: npcRoleDef(b.site.role, FACTIONS[b.side].race).weapon.item ?? undefined } : {}),
  };
}

/** Kinds an outlaw group sends that exist in the monster table. */
export function outlawKinds(id: OutlawId): MonsterKind[] {
  return OUTLAWS[id].kinds.filter((k) => MONSTERS[k]);
}
export function outlawsOf(f: FactionId): OutlawId | undefined {
  return (Object.keys(OUTLAWS) as OutlawId[]).find((o) => OUTLAWS[o].of === f && outlawKinds(o).length > 0);
}

/** Sends `n` outlaws of a group at the band, `dist` tiles from (x, y). */
export function sendOutlaws(game: Game, band: Band, id: OutlawId, n: number, x: number, y: number, dist: [number, number], level: number): void {
  const kinds = outlawKinds(id);
  if (!kinds.length) return;
  for (let i = 0; i < n; i++) {
    game.mobs.spawnAround(kinds[i % kinds.length]!, x, y, 1, dist[0], dist[1], {
      level, noBurn: true, noTier: true,
      onSpawn: (m) => {
        band.mobs.add(m);
        band.mobHp += m.maxHp;
      },
    });
  }
}

/** Drops dead outlaws from the list, keeping what each player did to them. Returns how many are left. */
export function countOutlaws(game: Game, band: Band): number {
  for (const m of band.mobs) {
    if (game.monsters.get(m.id) === m) continue;
    band.mobs.delete(m);
    if (m.hp > 0) band.mobHp -= m.maxHp; // gone without a fight
    else for (const [k, d] of m.hurtBy ?? []) band.damage.set(k, (band.damage.get(k) ?? 0) + d);
  }
  return band.mobs.size;
}

/** Takes the remaining outlaws out of the world (the band is over, or nobody is near). */
export function dropOutlaws(game: Game, band: Band): void {
  for (const m of band.mobs) {
    if (game.monsters.get(m.id) !== m) continue;
    game.monsters.delete(m.id);
    band.mobHp -= m.maxHp;
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'summon', x: round2(m.x), y: round2(m.y) });
  }
  band.mobs.clear();
}

/** Players who did at least `share` of the outlaws' hp, best first. */
export function fightersOf(band: Band, share: number): string[] {
  return [...band.damage].filter(([, d]) => band.mobHp > 0 && d >= share * band.mobHp).sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

function nearest<T extends { x: number; y: number }>(from: { x: number; y: number }, list: Iterable<T>, ok: (o: T) => boolean): { o: T; d: number } | null {
  let best: { o: T; d: number } | null = null;
  for (const o of list) {
    const d = Math.hypot(o.x - from.x, o.y - from.y);
    if ((!best || d < best.d) && ok(o)) best = { o, d };
  }
  return best;
}

/** One tick of a body in a fight: the nearest outlaw, else (patrols) the nearest rival, else back to (hx, hy). */
export function fightBody(game: Game, band: Band, b: Body, foes: Body[], hx: number, hy: number, dt: number): void {
  const now = game.world.simTime;
  if (b.actUntil && now >= b.actUntil) {
    b.act = undefined;
    b.actUntil = 0;
  }
  if (b.hp <= 0) return;
  if (!b.fighter) {
    b.state = band.mobs.size ? 'ALERT' : 'IDLE';
    b.act = band.mobs.size ? 'sit' : undefined;
    return;
  }
  const def = npcRoleDef(b.site.role, FACTIONS[b.side].race);
  const boost = band.boost?.(b.side) ?? 1;
  const mob = nearest(b, band.mobs, (m) => m.hp > 0 && !m.hidden && !m.burrowed);
  const foe = nearest(b, foes, standing);
  const onMob = !!mob && mob.d <= AGGRO && (!foe || mob.d <= foe.d + 3);
  const target = onMob ? mob : foe;
  if (!target || target.d > AGGRO + 4) {
    b.state = 'PATROL';
    stride(game, b, hx, hy, def.walk * dt);
    return;
  }
  b.state = 'COMBAT';
  b.a = Math.atan2(target.o.y - b.y, target.o.x - b.x);
  const reach = onMob ? def.weapon.range + monsterRadius((target.o as Monster).kind) : PATROL_REACH;
  if (target.d > reach) {
    stride(game, b, target.o.x, target.o.y, def.run * dt);
    return;
  }
  if (now < b.nextAttack) return;
  b.nextAttack = now + def.weapon.cooldown;
  b.act = 'attack';
  b.actUntil = now + ACT_SEC;
  game.sendNear(b.x, b.y, { t: 'fx', kind: 'slash', x: round2(b.x), y: round2(b.y), a: round2(b.a), r: round2(def.weapon.range) });
  if (!onMob) {
    hurtBody(game, band, target.o as Body, PATROL_HIT * boost);
    return;
  }
  const m = target.o as Monster;
  damageMonster(game, m, Math.max(1, Math.round(m.maxHp * GUARD_HIT * boost)), { npc: b.id }, true, false, { elem: 'physical' });
}

/** Straight steps with collision: bands fight on open ground. */
export function stride(game: Game, b: Body, x: number, y: number, step: number): void {
  const dx = x - b.x;
  const dy = y - b.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.3 || !(step > 0)) return;
  const len = Math.min(step, d);
  b.a = Math.atan2(dy, dx);
  const to = moveCircle(game.world, b.x, b.y, (dx / d) * len, (dy / d) * len, PLAYER_RADIUS, true);
  b.x = to.x;
  b.y = to.y;
}

/** A blow on a body, in shares of its hp. */
export function hurtBody(game: Game, band: Band, b: Body, share: number): void {
  if (b.hp <= 0) return;
  const dealt = (share * BODY_HP) / ((band.boost?.(b.side) ?? 1) * (band.tough ?? 1));
  b.hp = Math.max(0, b.hp - dealt);
  if (dealt >= 0.5) game.sendNear(b.x, b.y, { t: 'fx', kind: 'dmg', x: round2(b.x), y: round2(b.y), amount: Math.max(1, Math.round(dealt)) });
  if (b.hp <= 0) game.sendNear(b.x, b.y, { t: 'fx', kind: 'text', x: round2(b.x), y: round2(b.y - 1), text: `🆘 ${b.site.name} gục ngã!` });
}

/** AI of an outlaw of the band (monsters.ts updateOne): true = handled. Against players the normal AI takes over. */
export function outlawTick(game: Game, band: Band, m: Monster, dt: number, players: Player[]): boolean {
  m.huntKey = undefined;
  m.stalker = false;
  m.raidCoreId = undefined;
  m.packKey = undefined;
  const { mobs } = game;
  const now = game.world.simTime;
  if (Math.hypot(m.x - band.x, m.y - band.y) > LEASH) {
    m.ai = 'return';
    mobs.moveTo(m, band.x, band.y, mobs.speedOf(m) * dt);
    return true;
  }
  const body = nearest(m, band.bodies, standing);
  const pl = nearest(m, players, (p) => !p.dead && !mobs.isSheltered(p));
  // Whoever hit it is as good as 4 tiles nearer.
  const hit = pl && m.hurtBy?.has(pl.o.key) ? 4 : 0;
  if (pl && pl.d <= AGGRO && (!body || pl.d - hit <= body.d)) return false;
  if (!body) {
    m.ai = 'idle';
    return true;
  }
  const def = MONSTERS[m.kind];
  const b = body.o;
  const share = b.fighter ? OUTLAW_HIT : OUTLAW_HIT_SOFT;
  m.a = Math.atan2(b.y - m.y, b.x - m.x);
  if (def.ranged && body.d <= def.ranged.range) {
    m.ai = 'attack';
    if (now < m.nextAttack) return true;
    m.nextAttack = now + def.attackCooldown / attackRate(m);
    const dur = body.d / def.ranged.speed;
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'bone', x: round2(m.x), y: round2(m.y), x2: round2(b.x), y2: round2(b.y), dur: round2(dur) });
    game.projectiles.add(dur, () => hurtBody(game, band, b, share));
    return true;
  }
  const reach = PLAYER_RADIUS + monsterRadius(m.kind) + 0.4;
  if (body.d > reach) {
    m.ai = 'chase';
    mobs.moveTo(m, b.x, b.y, mobs.speedOf(m) * dt);
    return true;
  }
  m.ai = 'attack';
  // The blow lands through windupLands (npcAi.ts → diplomacy.ts); its damage is the share.
  if (now >= m.nextAttack) mobs.startWindup(m, { key: `npc:${b.id}`, x: b.x, y: b.y }, reach, share, def.attackCooldown, attackRate(m));
  return true;
}

/** C2S npcHelp on a body: a bandage or medicine heals it, a fallen one stands up. True = done. */
export function helpBody(game: Game, s: Session, p: Player, b: Body): boolean {
  if (p.dead || p.dungeon || Math.hypot(p.x - b.x, p.y - b.y) > NPC_HELP_RANGE + 0.6) {
    game.toast(s, `Lại gần ${b.site.name} để giúp`, 'error');
    return false;
  }
  if (b.hp >= BODY_HP * 0.95) {
    game.toast(s, `${b.site.name} đang khỏe`);
    return false;
  }
  const use = NPC_HELP_ITEMS.find((h) => countItem(p.inv, h.item) > 0);
  if (!use) {
    game.toast(s, `Cần ${NPC_HELP_ITEMS.map((h) => ITEMS[h.item].icon).join(' ')} để cứu ${b.site.name}`, 'error');
    return false;
  }
  removeItem(p.inv, use.item, 1);
  const before = b.hp;
  b.hp = Math.min(BODY_HP, b.hp + BODY_HP * Math.max(0.3, use.heal));
  game.sendNear(b.x, b.y, { t: 'fx', kind: 'heal', x: round2(b.x), y: round2(b.y), amount: Math.round(b.hp - before) });
  game.toast(s, `💚 Đã băng bó cho ${b.site.name} (−1 ${ITEMS[use.item].icon})`);
  return true;
}

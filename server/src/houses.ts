/**
 * Houses (v3): every player owns one house (the `core` building), placed by the server on first entry
 * at a home site (sites.ts), far from other houses. Its fence (radius fenceRadius(level)) stops monsters while the house has armor;
 * monsters that run into it hit it for houseHitDamage(kind, day) armor. At 0 armor the fence is broken
 * and monsters walk in; the house itself is never destroyed. Players upgrade / reinforce / repair it,
 * use it as storage, craft at it, and always respawn there.
 */
import {
  FENCE_HIT_INTERVAL,
  INTERACT_RANGE,
  ITEMS,
  MAX_CORE_LEVEL,
  RAID_HITS_BEFORE_LEAVE,
  XP_REWARDS,
  adjustedHouseCost,
  canAfford,
  coreLevelDef,
  countItem,
  fenceRadius,
  houseDist,
  houseHitDamage,
  houseMaxArmor,
  insideFence,
  maxReinforce,
  reinforceCost,
  removeCost,
  removeItem,
  repairWoodFor,
  type Cost,
  type HouseLike,
  type ItemId,
} from '../../shared/index';
import { pushContainer } from './chests';
import { classRepairBonus } from './classes';
import type { Game, Session } from './game';
import { log } from './log';
import type { Monster } from './monsters';
import { findFreeSpot, tileHasEntity, worldSpawnPoint, type Player } from './players';
import { round2 } from './util';
import { houseStorage, nodeState, type Building } from './world';
import { giveXpWithFx } from './xp';

export function houseLike(b: Building): HouseLike {
  return { x: b.x, y: b.y, level: b.level ?? 1 };
}

export function costLabel(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, qty]) => `${qty} ${ITEMS[item].icon}`).join(' ');
}

export class HouseSystem {
  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Queries

  houseOf(key: string): Building | undefined {
    return this.game.world.coreOf(key);
  }

  all(): Building[] {
    return [...this.game.world.byType('core')];
  }

  /**
   * Defended = the owner or one of the owner's town members is in the open world (game.present: a player down in a
   * dungeon counts as away). Only defended houses lose armor.
   */
  defended(b: Building): boolean {
    const game = this.game;
    if (game.present(b.ownerKey)) return true;
    const town = game.towns.townOf(b.ownerKey);
    return !!town && town.members.some((k) => game.present(k));
  }

  /** (x, y) lies within fenceRadius + extra of some house (nothing spawns there). */
  nearAnyHouse(x: number, y: number, extra = 3): boolean {
    for (const b of this.game.world.byType('core')) if (houseDist(houseLike(b), x, y) < fenceRadius(b.level ?? 1) + extra) return true;
    return false;
  }

  /** Inside the fence of the player's own house or of a town member's house (counts as every crafting station). */
  insideHomeFence(p: Player): boolean {
    const own = this.houseOf(p.key);
    if (own && insideFence(houseLike(own), p.x, p.y)) return true;
    const town = this.game.towns.townOf(p.key);
    if (!town) return false;
    for (const k of town.members) {
      const b = k === p.key ? undefined : this.houseOf(k);
      if (b && insideFence(houseLike(b), p.x, p.y)) return true;
    }
    return false;
  }

  /** A player can work on / open house `b` from inside its fence or within INTERACT_RANGE of it. */
  inReach(p: Player, b: Building, extra = 0): boolean {
    const h = houseLike(b);
    return houseDist(h, p.x, p.y) < fenceRadius(h.level) + extra || houseDist(h, p.x, p.y) <= INTERACT_RANGE + extra;
  }

  /** Free spot right next to a house (inside its fence). */
  spotNear(b: Building): { x: number; y: number } {
    const world = this.game.world;
    return findFreeSpot(world, b.x + 0.5, b.y + 1.5, fenceRadius(b.level ?? 1) - 1) ?? findFreeSpot(world, b.x + 0.5, b.y + 0.5, 10) ?? worldSpawnPoint(world);
  }

  /** Respawn always goes to the player's own house. */
  respawnSpot(p: Player): { x: number; y: number } {
    const b = this.houseOf(p.key);
    return b ? this.spotNear(b) : worldSpawnPoint(this.game.world);
  }

  /**
   * The house whose intact fence stops a monster of radius `r` moving (ox, oy) -> (nx, ny), if any.
   * Outside a fence a monster cannot get closer than radius + r to the house; inside, not farther than radius - r.
   */
  fenceBetween(ox: number, oy: number, nx: number, ny: number, r: number): Building | undefined {
    for (const b of this.game.world.byType('core')) {
      if (b.hp <= 0) continue;
      const fr = fenceRadius(b.level ?? 1);
      const cx = b.x + 0.5;
      const cy = b.y + 0.5;
      const dOld = Math.hypot(ox - cx, oy - cy);
      if (dOld > fr + r + 2) continue;
      const dNew = Math.hypot(nx - cx, ny - cy);
      if (dOld >= fr ? dNew < fr + r && dNew < dOld : dNew > fr - r && dNew > dOld) return b;
    }
    return undefined;
  }

  // ---------------------------------------------------------------- Placement

  /**
   * Gives the player a house if they have none (first entry into a v3 world) and puts them next to it.
   * The site comes from the SiteManager (a free pre-shaped home site, else a dynamic spot).
   * Returns true if a house was created. Call before the player is marked in-world.
   */
  ensureHouse(p: Player): boolean {
    const game = this.game;
    const world = game.world;
    if (this.houseOf(p.key)) return false;
    const site = game.sites.claim(world, p.key, {
      houses: this.all().map((b) => ({ x: b.x, y: b.y })),
      nests: game.nests.list().map((n) => ({ x: n.x, y: n.y })),
      blocked: (x, y) => game.treasures.occupies(x, y) || tileHasEntity(game, x, y, true, true),
    });
    const gone = new Set(site.removedNodes);
    const added = new Map(site.addedNodes.map((n) => [n.id, n]));
    // Clear the house tile and its 8 neighbours for good (no regrowth there).
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = world.nodeObjAt(site.x + dx, site.y + dy);
        if (!n) continue;
        world.removeNode(n);
        if (added.has(n.id)) added.delete(n.id);
        else gone.add(n.id);
      }
    }
    world.regrow = world.regrow.filter((r) => Math.abs(r.x - site.x) > 1 || Math.abs(r.y - site.y) > 1);
    const blocker = world.buildingObjAt(site.x, site.y);
    if (blocker) throw new Error(`home site ${site.x},${site.y} is taken by ${blocker.id}`);
    const b = world.addBuilding('core', site.x, site.y, p.name, { level: 1, reinforce: 0, hp: houseMaxArmor(1, 0), biome: site.biome });
    for (const id of gone) game.broadcastWorld({ t: 'nodeGone', id });
    for (const n of added.values()) if (world.nodes.get(n.id) === n) game.broadcastWorld({ t: 'node', node: nodeState(n) });
    game.broadcastBuilding(b);
    game.nests.ensureNear(b);
    const spot = this.spotNear(b);
    p.x = spot.x;
    p.y = spot.y;
    p.lastPosAt = performance.now();
    log(`House for ${p.name} at ${site.x},${site.y} (${site.biome})`);
    return true;
  }

  // ---------------------------------------------------------------- Armor

  /** Removes armor from a house (clamped at 0; the house is never destroyed). */
  damage(b: Building, amount: number, at?: { x: number; y: number }): void {
    if (b.type !== 'core' || b.hp <= 0 || !(amount > 0)) return;
    const before = b.hp;
    b.hp = Math.max(0, b.hp - amount);
    const p = at ?? { x: b.x + 0.5, y: b.y + 0.5 };
    this.game.sendNear(p.x, p.y, { t: 'fx', kind: 'dmg', x: round2(p.x), y: round2(p.y), amount: Math.round(before - b.hp) });
    this.game.broadcastBuilding(b);
    if (b.hp <= 0) this.onBroken(b);
  }

  /**
   * A monster ran into house `b`'s fence: hit it (at most once per FENCE_HIT_INTERVAL; only defended houses
   * lose armor). After RAID_HITS_BEFORE_LEAVE hits the monster gives up and leaves.
   */
  fenceHit(m: Monster, b: Building): void {
    const game = this.game;
    const now = game.world.simTime;
    if (m.leaving || now < m.nextFenceHit) return;
    m.nextFenceHit = now + FENCE_HIT_INTERVAL;
    const cx = b.x + 0.5;
    const cy = b.y + 0.5;
    const ang = Math.atan2(m.y - cy, m.x - cx);
    m.a = ang + Math.PI;
    if (b.hp <= 0) return;
    m.fenceHits++;
    m.hitCoreId = b.id;
    m.hitCoreAt = now;
    if (this.defended(b)) {
      const r = fenceRadius(b.level ?? 1);
      this.damage(b, houseHitDamage(m.kind, game.world.day), { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
    }
    if (m.fenceHits >= RAID_HITS_BEFORE_LEAVE && game.monsters.has(m.id)) {
      game.mobs.startLeaving(m, b);
      log(`${m.id} (${m.kind}) leaves ${b.owner}'s house after ${m.fenceHits} fence hits`);
    }
  }

  private onBroken(b: Building): void {
    const game = this.game;
    log(`${b.owner}'s fence is broken (day ${game.world.day})`);
    const owner = game.sessionOf(b.ownerKey);
    if (owner) game.banner(owner, 'blood', '🚨 Hàng rào đã bị phá!', 'Quái đang tràn vào. Sửa nhà bằng gỗ (phím R)');
    const town = game.towns.townOf(b.ownerKey);
    const name = game.players.get(b.ownerKey)?.display ?? b.owner;
    for (const k of town?.members ?? []) {
      if (k === b.ownerKey) continue;
      const s = game.sessionOf(k);
      if (s?.inWorld) game.toast(s, `Hàng rào nhà của ${name} đã bị phá!`, 'error');
    }
  }

  // ---------------------------------------------------------------- Actions

  /** Own house within reach, or a toast explaining why not. */
  private ownHouse(s: Session, p: Player, what: string): Building | undefined {
    if (p.dead) return undefined;
    const b = this.houseOf(p.key);
    if (!b) {
      this.game.toast(s, 'Bạn chưa có nhà', 'error');
      return undefined;
    }
    if (!this.inReach(p, b)) {
      this.game.toast(s, `Hãy về trong hàng rào nhà mình để ${what}`, 'error');
      return undefined;
    }
    return b;
  }

  handleUpgrade(s: Session, p: Player): void {
    const game = this.game;
    const b = this.ownHouse(s, p, 'nâng cấp');
    if (!b) return;
    const level = b.level ?? 1;
    if (level >= MAX_CORE_LEVEL) {
      game.toast(s, 'Nhà đã đạt cấp tối đa', 'error');
      return;
    }
    const next = coreLevelDef(level + 1);
    const cost = adjustedHouseCost(next.upgradeCost, p.eff);
    if (!canAfford(p.inv, cost)) {
      game.toast(s, `Thiếu nguyên liệu: cần ${costLabel(cost)}`, 'error');
      return;
    }
    removeCost(p.inv, cost);
    b.level = level + 1;
    b.maxHp = houseMaxArmor(b.level, b.reinforce ?? 0);
    b.hp = b.maxHp;
    const storage = houseStorage(b.level);
    while (b.slots!.length < storage) b.slots!.push(null);
    game.broadcastBuilding(b);
    pushContainer(game, b);
    game.systemChat(`${p.display} đã nâng nhà lên cấp ${b.level}: ${next.name}`);
    game.toast(s, `Nhà cấp ${b.level}: hàng rào ${next.claimRadius} ô, giáp ${b.maxHp}, kho ${storage} ô${next.turret ? ', có tháp tự bắn' : ''}`);
    log(`${p.name} upgraded their house to level ${b.level}`);
    giveXpWithFx(game, p, XP_REWARDS.coreUpgrade);
    game.towns.onCoreChanged(p.key);
    game.story.check(p);
  }

  handleReinforce(s: Session, p: Player): void {
    const game = this.game;
    const b = this.ownHouse(s, p, 'gia cố');
    if (!b) return;
    const level = b.level ?? 1;
    const done = b.reinforce ?? 0;
    const max = maxReinforce(level);
    if (done >= max) {
      game.toast(s, `Đã gia cố tối đa (${done}/${max}). Nâng cấp nhà để gia cố thêm`, 'error');
      return;
    }
    const cost = adjustedHouseCost(reinforceCost(done), p.eff);
    if (!canAfford(p.inv, cost)) {
      game.toast(s, `Thiếu nguyên liệu: cần ${costLabel(cost)}`, 'error');
      return;
    }
    removeCost(p.inv, cost);
    b.reinforce = done + 1;
    const added = houseMaxArmor(level, b.reinforce) - b.maxHp;
    b.maxHp += added;
    b.hp = Math.min(b.maxHp, b.hp + added);
    game.broadcastBuilding(b);
    game.toast(s, `Đã gia cố nhà: +${added} giáp tối đa (${b.reinforce}/${max})`);
    game.story.onReinforce(p);
  }

  handleRepair(s: Session, p: Player): void {
    const game = this.game;
    const b = this.ownHouse(s, p, 'sửa nhà');
    if (!b) return;
    const missing = b.maxHp - b.hp;
    if (missing <= 0) {
      game.toast(s, 'Nhà đang đầy giáp', 'error');
      return;
    }
    const wood = countItem(p.inv, 'wood');
    // Round B engineer passive: + armor per wood (classes.ts classRepairBonus).
    const eff = { ...p.eff, repairPerWood: p.eff.repairPerWood + classRepairBonus(p) };
    const restored = Math.min(missing, Math.floor(wood * eff.repairPerWood));
    if (wood <= 0 || restored <= 0) {
      game.toast(s, 'Cần gỗ để sửa nhà', 'error');
      return;
    }
    const used = repairWoodFor(restored, eff);
    removeItem(p.inv, 'wood', used);
    const wasBroken = b.hp <= 0;
    b.hp += restored;
    game.broadcastBuilding(b);
    game.sendNear(b.x + 0.5, b.y + 0.5, { t: 'fx', kind: 'heal', x: b.x + 0.5, y: b.y + 0.5, amount: restored });
    game.toast(s, `Đã sửa nhà: +${restored} giáp (−${used} 🪵)${wasBroken ? ' · hàng rào đã dựng lại' : ''}`);
    game.story.onRepair(p);
  }
}

/**
 * What the 24 blessings of the gods do (shared/gods.ts GODS[].blessings). One blessing is in use at a time (Player.gods.blessing).
 *
 * - Passive ones (cooldown 0) act through hooks: canBeTargeted (status.ts: beast_peace, night_veil, duel_mark), moverOf (water_walk),
 *   publicState (sun_lantern glow), onKill (tide_breath, last_words). second_dawn answers GodSystem.saves.
 * - C2S blessUse { x, y } = the point under the cursor. The cooldown starts only when the blessing did something.
 * - Timed ones (field_anvil, field_alchemy, duel_mark, dawn_ward) run in `on`; stations.ts and smithing.ts ask works().
 */
import {
  BUILDINGS,
  GODS,
  ITEMS,
  LAYERS,
  MONSTERS,
  NODES,
  NODE_CHUNK,
  TREASURES,
  WAYSTONE_RANGE,
  ZONES,
  layerAt,
  moveCircle,
  circleBlocked,
  tileBlocked,
  type SenseView,
  type SkillFx,
  type StatusId,
} from '../../shared/index';
import { addBreath, submerged } from './breath';
import { dashPlayer } from './cast';
import { sinceCombat } from './classes';
import { isBossKind, knockbackHit, landHit, monstersOfPlayer, playerHit } from './combat';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import type { GodSystem } from './gods';
import { monsterRadius, type Monster } from './monsters';
import { findFreeSpot, moverOf, zoneOf, type Player } from './players';
import { protect } from './protection';
import { applyStatus, cleanseStatus } from './status';
import { pushStructure } from './structures';
import { isNum, round2 } from './util';
import { waystones } from './waystones';

type Msg = Record<string, unknown>;
type Pt = { x: number; y: number };

/** Seconds field_anvil and field_alchemy stay open. */
export const FIELD_WORK_SEC = 60;
export const DUEL_SEC = 15;
const WARD_SEC = 5;
const WARD_R = 3;
const WALL_SEC = 10;
const BAD: StatusId[] = ['poison', 'bleed', 'burn', 'curse', 'slow', 'weaken', 'root', 'stun', 'freeze'];
/** Way of soul_guide: tiles searched at most around the two ends. */
const PATH_BOX = 110;

/** Ground monsters cannot cross for a while: a circle (dawn_ward) or a wall. */
interface Barrier {
  zone: string | undefined;
  until: number;
  circle?: Pt & { r: number };
  wall?: { a: Pt; b: Pt };
  /** Which side of the wall each monster stood on. */
  side: Map<string, number>;
}
interface Decoy extends Pt {
  zone: string | undefined;
  until: number;
  ids: Set<string>;
}

export class Blessings {
  private readonly on = new Map<string, { id: string; until: number }>();
  private barriers: Barrier[] = [];
  private decoys: Decoy[] = [];

  constructor(private readonly game: Game, private readonly gods: GodSystem) {}

  private get now(): number {
    return this.game.world.simTime;
  }

  /** Seconds the timed blessing in use still runs. */
  active(p: Player): number {
    const o = this.on.get(p.key);
    return o && o.until > this.now ? Math.ceil(o.until - this.now) : 0;
  }

  /** field_anvil / field_alchemy is open for `p`. */
  works(p: Player, id: 'field_anvil' | 'field_alchemy'): boolean {
    const o = this.on.get(p.key);
    return o?.id === id && o.until > this.now;
  }

  /** Level of the best alchemy lab of the player's own (field_alchemy). */
  alchemyLevel(p: Player): number {
    let best = 0;
    for (const b of this.game.world.byType('alchemy_lab')) if (b.ownerKey === p.key) best = Math.max(best, b.lvl);
    return best;
  }

  stop(p: Player): void {
    this.on.delete(p.key);
    p.gods.duel = undefined;
    p.gods.veil = false;
  }

  clear(): void {
    this.on.clear();
    this.barriers = [];
    this.decoys = [];
  }

  // ---------------------------------------------------------------- Passive

  onKill(p: Player, m: Monster): void {
    if (p.gods.blessing === 'tide_breath' && submerged(p)) addBreath(p, 15);
    if (p.gods.blessing === 'last_words' && m.tier) this.lastWords(p, m);
  }

  private lastWords(p: Player, m: Monster): void {
    const s = this.game.sessionOf(p.key);
    const a = atlasOf(this.game);
    if (!s || !a) return;
    const at = this.game.rooms.worldPos(p);
    const here = layerAt(at.x, at.y);
    const near = <T extends Pt>(list: T[]): T | undefined =>
      list.filter((o) => layerAt(o.x, o.y) === here).sort((q, r) => Math.hypot(q.x - at.x, q.y - at.y) - Math.hypot(r.x - at.x, r.y - at.y))[0];
    const hidden = near(a.locations.filter((l) => l.hidden && !this.game.explore.knows(p, l.id)));
    if (hidden && Math.hypot(hidden.x - at.x, hidden.y - at.y) < 160) {
      this.game.toast(s, `📜 ${MONSTERS[m.kind].name} thì thầm về một nơi: ${hidden.name}`);
      this.game.explore.reveal(p, hidden.id, 'Lời Cuối', true);
      return;
    }
    let boss: Monster | undefined;
    for (const b of this.game.monsters.values()) {
      if (isBossKind(b.kind) && layerAt(b.x, b.y) === here && (!boss || Math.hypot(b.x - at.x, b.y - at.y) < Math.hypot(boss.x - at.x, boss.y - at.y))) boss = b;
    }
    if (!boss) return;
    const weak = Object.entries(MONSTERS[boss.kind].resist ?? {}).sort((x, y) => y[1] - x[1])[0];
    const name = MONSTERS[boss.kind].name;
    this.game.toast(s, weak && weak[1] > 1 ? `📜 Lời trăng trối: "${name} sợ ${ELEMENT_NAMES[weak[0]]}"` : `📜 Lời trăng trối: "${name} không sợ thứ gì, chỉ sợ kẻ kiên nhẫn"`);
  }

  /** A deadly hit: 1 hp and some room. */
  secondDawn(p: Player): boolean {
    const g = p.gods;
    if (g.blessing !== 'second_dawn' || (g.cd.second_dawn ?? 0) > this.now) return false;
    g.cd.second_dawn = this.now + this.gods.cooldown(p, 3600);
    p.hp = 1;
    p.dead = false;
    cleanseStatus(p, BAD);
    for (const m of [...monstersOfPlayer(this.game, p).values()]) if (Math.hypot(m.x - p.x, m.y - p.y) <= 5) knockbackHit(this.game, m, p.x, p.y, 4);
    protect(this.game, p, 'grace', 2);
    this.fx(p, 'burst', p.x, p.y, { r: 5, skin: 'holy' });
    const s = this.game.sessionOf(p.key);
    if (s) this.game.banner(s, 'info', '🌅 Bình Minh Thứ Hai', 'Còn 1 máu: rời khỏi đây ngay');
    this.gods.push(p);
    return true;
  }

  // ---------------------------------------------------------------- C2S blessUse

  handleUse(s: Session, p: Player, m: Msg): void {
    const g = p.gods;
    const err = (t: string) => this.game.toast(s, t, 'error');
    if (p.dead || p.surv.sleeping) return;
    const def = g.patron ? GODS[g.patron].blessings.find((b) => b.id === g.blessing) : undefined;
    if (!def) return err('Chưa có phước lành nào đang dùng');
    if (def.cooldown === 0 || def.id === 'second_dawn') return err(`${def.icon} ${def.name} tự có tác dụng`);
    const left = (g.cd[def.id] ?? 0) - this.now;
    if (left > 0) return err(`${def.name} hồi sau ${Math.ceil(left)} giây`);
    const at = { x: isNum(m.x) ? m.x : p.x, y: isNum(m.y) ? m.y : p.y };
    const why = this.use(s, p, def.id, at);
    if (why === 'free') return this.gods.push(p);
    if (why) return err(why);
    g.cd[def.id] = this.now + this.gods.cooldown(p, def.cooldown);
    this.gods.push(p);
  }

  /** Does it. Returns why not, 'free' = done without starting the cooldown, '' = done. */
  private use(s: Session, p: Player, id: string, at: Pt): string {
    const { game } = this;
    const zone = zoneOf(p);
    const mobs = () => [...monstersOfPlayer(game, p).values()].filter((m) => m.hp > 0);
    const normal = (r: number) => mobs().filter((m) => !isBossKind(m.kind) && Math.hypot(m.x - p.x, m.y - p.y) <= r);
    const d = Math.hypot(at.x - p.x, at.y - p.y);
    const toward = d > 0.01 ? { x: (at.x - p.x) / d, y: (at.y - p.y) / d } : { x: Math.cos(p.a), y: Math.sin(p.a) };
    /** The point, at most `r` away. */
    const within = (r: number): Pt => (d <= r ? at : { x: p.x + toward.x * r, y: p.y + toward.y * r });
    switch (id) {
      case 'dawn_ward': {
        this.barriers.push({ zone, until: this.now + WARD_SEC, circle: { x: p.x, y: p.y, r: WARD_R }, side: new Map() });
        for (const m of normal(WARD_R)) knockbackHit(game, m, p.x, p.y, WARD_R + 0.4 - Math.hypot(m.x - p.x, m.y - p.y));
        this.on.set(p.key, { id, until: this.now + WARD_SEC });
        this.fx(p, 'zone', p.x, p.y, { r: WARD_R, dur: WARD_SEC, skin: 'holy' });
        return '';
      }
      case 'riptide': {
        const list = normal(6);
        if (!list.length) return 'Không có quái nào trong 6 ô';
        const c = within(6);
        for (const m of list) knockbackHit(game, m, c.x, c.y, -12);
        this.fx(p, 'pull', c.x, c.y, { r: 3, skin: 'ice' });
        return '';
      }
      case 'green_thumb': {
        let n = 0;
        for (const b of game.world.buildingsNear(p.x, p.y, 6)) {
          if (p.dungeon || !BUILDINGS[b.type].farm || !b.proc?.crop || (b.proc.grow ?? 0) >= 1) continue;
          b.proc.grow = 1;
          pushStructure(game, b);
          this.fx(p, 'heal_area', b.x + 0.5, b.y + 0.5, { r: 0.7, skin: 'nature' });
          n++;
        }
        return n ? '' : 'Quanh đây không có cây trồng nào đang lớn';
      }
      case 'root_road':
        return this.rootRoad(s, p);
      case 'field_anvil':
      case 'field_alchemy':
        if (this.gods.trials.of(p)) return 'Đang trong thử thách';
        if (id === 'field_alchemy' && !this.alchemyLevel(p)) return 'Bạn chưa có Phòng giả kim nào';
        this.on.set(p.key, { id, until: this.now + FIELD_WORK_SEC });
        return '';
      case 'ore_sense': {
        if (p.dungeon) return 'Trong này không có mạch quặng';
        const marks: SenseView['marks'] = [];
        for (const c of game.world.chunksAround(Math.floor(p.x), Math.floor(p.y), Math.ceil(30 / NODE_CHUNK) + 1)) {
          for (const n of game.world.nodesInChunk(c)) {
            const k = NODES[n.kind];
            if (n.kind === 'rock' || k.tool !== 'stone_pickaxe' || Math.hypot(n.x + 0.5 - p.x, n.y + 0.5 - p.y) > 30) continue;
            marks.push({ x: n.x + 0.5, y: n.y + 0.5, icon: ITEMS[k.drops[0]!.item].icon, label: k.name });
          }
        }
        if (!marks.length) return 'Trong 30 ô không có mạch quặng nào';
        marks.sort((q, r) => Math.hypot(q.x - p.x, q.y - p.y) - Math.hypot(r.x - p.x, r.y - p.y));
        game.send(s, { t: 'sense', v: { sec: 20, marks: marks.slice(0, 60) } });
        return '';
      }
      case 'stone_wall': {
        const c = within(5);
        const nx = -toward.y;
        const ny = toward.x;
        const a = { x: c.x - nx * 2.5, y: c.y - ny * 2.5 };
        const b = { x: c.x + nx * 2.5, y: c.y + ny * 2.5 };
        this.barriers.push({ zone, until: this.now + WALL_SEC, wall: { a, b }, side: new Map() });
        for (let i = 0; i < 5; i++) this.fx(p, 'zone', a.x + nx * (i + 0.5), a.y + ny * (i + 0.5), { r: 0.6 + i * 0.001, dur: WALL_SEC, skin: 'earth' });
        return '';
      }
      case 'secret_eye':
        return this.secretEye(s, p);
      case 'shadow_step': {
        const t = mobs()
          .filter((m) => !m.burrowed && Math.hypot(m.x - p.x, m.y - p.y) <= 7)
          .sort((q, r) => Math.hypot(q.x - at.x, q.y - at.y) - Math.hypot(r.x - at.x, r.y - at.y))[0];
        if (!t || Math.hypot(t.x - at.x, t.y - at.y) > 3) return 'Hãy chỉ vào một mục tiêu trong 7 ô';
        const map = game.mapOf(p);
        const base = Math.atan2(t.y - p.y, t.x - p.x);
        for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4]) {
          const r = monsterRadius(t.kind) + 0.75;
          const x = t.x + Math.cos(base + off) * r;
          const y = t.y + Math.sin(base + off) * r;
          if (circleBlocked(map, x, y, 0.35, false)) continue;
          this.fx(p, 'dash', p.x, p.y, { x2: x, y2: y, skin: 'shadow' });
          this.teleport(s, p, x, y);
          return '';
        }
        return 'Sau lưng nó không có chỗ đứng';
      }
      case 'storm_dash': {
        const from = { x: p.x, y: p.y };
        if (dashPlayer(game, p, toward.x, toward.y, 4) < 0.5) return 'Vướng vật cản';
        this.fx(p, 'dash', from.x, from.y, { x2: p.x, y2: p.y, skin: 'lightning' });
        game.send(s, { t: 'correct', x: p.x, y: p.y });
        return '';
      }
      case 'duel_mark': {
        const t = mobs().filter((m) => Math.hypot(m.x - p.x, m.y - p.y) <= 10).sort((q, r) => Math.hypot(q.x - at.x, q.y - at.y) - Math.hypot(r.x - at.x, r.y - at.y))[0];
        if (!t || Math.hypot(t.x - at.x, t.y - at.y) > 3) return 'Hãy chỉ vào một quái trong 10 ô';
        p.gods.duel = { mob: t.id, until: this.now + DUEL_SEC };
        this.on.set(p.key, { id, until: this.now + DUEL_SEC });
        applyStatus(game, { kind: 'monster', m: t }, 'taunted', DUEL_SEC, 1, p.key);
        this.fx(p, 'aura', t.x, t.y, { r: 1.2, skin: 'lightning' });
        return '';
      }
      case 'sky_wrath': {
        const c = within(9);
        const r = 2.6;
        this.fx(p, 'telegraph', c.x, c.y, { r, dur: 2 });
        game.projectiles.add(2, () => {
          game.sendNear(c.x, c.y, { t: 'fx', kind: 'burst', x: round2(c.x), y: round2(c.y), r, skin: 'lightning' }, zone);
          if (p.dead || zoneOf(p) !== zone) return;
          for (const m of mobs()) {
            if (Math.hypot(m.x - c.x, m.y - c.y) > r + monsterRadius(m.kind)) continue;
            landHit(game, p, m, playerHit(game, p, 4.5, undefined, { target: m, skill: true, element: 'lightning' }), { skill: true });
          }
        });
        return '';
      }
      case 'soul_guide':
        return this.soulGuide(s, p);
      case 'ferry_soul': {
        if (p.dungeon) return 'Hãy ra ngoài trời trước';
        const l = layerAt(p.x, p.y);
        const own = waystones(game).filter((w) => p.waystones.includes(w.zone));
        const same = own.filter((w) => layerAt(w.loc.x, w.loc.y) === l);
        const to = (same.length ? same : own).sort((q, r) => Math.hypot(q.loc.x - p.x, q.loc.y - p.y) - Math.hypot(r.loc.x - p.x, r.loc.y - p.y))[0];
        if (!to) return 'Chưa kết nối cột dịch chuyển nào';
        const spot = findFreeSpot(game.world, to.loc.x + 0.5, to.loc.y + WAYSTONE_RANGE * 0.5, 12);
        if (!spot) return 'Cột dịch chuyển không có chỗ trống';
        this.fx(p, 'summon', p.x, p.y, {});
        game.layers.moveTo(p, spot.x, spot.y);
        game.toast(s, `⚰️ Morrigan đưa bạn về cột ${ZONES[to.zone].name}`);
        return '';
      }
      case 'venom_edge': {
        cleanseStatus(p, BAD);
        this.decoys.push({ x: p.x, y: p.y, zone, until: this.now + 4, ids: new Set(normal(9).map((m) => m.id)) });
        applyStatus(game, { kind: 'player', p }, 'stealth', 4, 0, p.key);
        this.fx(p, 'zone', p.x, p.y, { r: 0.8, dur: 4, skin: 'poison' });
        return '';
      }
      case 'stone_gaze': {
        const list = normal(5).filter((m) => Math.cos(Math.atan2(p.y - m.y, p.x - m.x) - m.a) > 0.5);
        if (!list.length) return 'Không có quái nào đang nhìn bạn trong 5 ô';
        for (const m of list) {
          applyStatus(game, { kind: 'monster', m }, 'stun', 3, 1, p.key);
          this.fx(p, 'burst', m.x, m.y, { r: 0.8, skin: 'earth' });
        }
        return '';
      }
    }
    return 'Phước lành này chưa dùng được';
  }

  private rootRoad(s: Session, p: Player): string {
    if (p.dungeon) return 'Trong này không có cây lớn';
    const w = this.game.world;
    const tx = Math.floor(p.x);
    const ty = Math.floor(p.y);
    let tree: Pt | null = null;
    for (let y = ty - 2; y <= ty + 2; y++) {
      for (let x = tx - 2; x <= tx + 2; x++) {
        const k = w.nodeAt(x, y);
        if (!k || NODES[k].tool !== 'stone_axe') continue;
        if (!tree || Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) < Math.hypot(tree.x + 0.5 - p.x, tree.y + 0.5 - p.y)) tree = { x, y };
      }
    }
    if (!tree) return 'Hãy đứng cạnh một cây lớn';
    const mark = p.gods.mark;
    if (!mark) {
      p.gods.mark = tree;
      this.game.toast(s, '🌳 Đã đánh dấu cây này. Dùng ở một cây lớn khác để ra ở đây');
      return 'free';
    }
    if (Math.hypot(mark.x - tree.x, mark.y - tree.y) < 4) {
      p.gods.mark = null;
      this.game.toast(s, '🌳 Đã bỏ dấu ở cây này');
      return 'free';
    }
    const k = w.nodeAt(mark.x, mark.y);
    if (!k || NODES[k].tool !== 'stone_axe') {
      p.gods.mark = tree;
      this.game.toast(s, '🌳 Cây đã đánh dấu không còn nữa. Dấu chuyển sang cây này');
      return 'free';
    }
    if (sinceCombat(this.game, p) < 5) return 'Rễ cây không mở khi bạn đang đánh nhau';
    const spot = findFreeSpot(w, mark.x + 0.5, mark.y + 0.5, 4);
    if (!spot) return 'Quanh cây kia không có chỗ đứng';
    this.fx(p, 'roots', p.x, p.y, { r: 1.5, dur: 1, skin: 'nature' });
    p.gods.mark = tree; // the way back
    this.game.layers.moveTo(p, spot.x, spot.y);
    this.game.toast(s, '🌳 Bạn bước ra khỏi thân cây');
    return '';
  }

  private secretEye(s: Session, p: Player): string {
    const marks: SenseView['marks'] = [];
    const here = p.dungeon?.id ?? null;
    const near = (o: Pt) => Math.hypot(o.x + 0.5 - p.x, o.y + 0.5 - p.y) <= 25;
    const room = this.game.rooms.roomOf(p);
    const a = atlasOf(this.game);
    for (const c of this.game.treasures.list()) {
      if ((c.site ?? null) === (room?.site?.id ?? null) && (!here || room) && near(c)) marks.push({ x: c.x + 0.5, y: c.y + 0.5, icon: TREASURES[c.tier]?.icon ?? '🧰', label: 'Rương' });
    }
    for (const n of a?.notes ?? []) if ((n.site ?? null) === (room?.site?.id ?? null) && (!here || room) && near(n)) marks.push({ x: n.x + 0.5, y: n.y + 0.5, icon: '📜', label: 'Ghi chép' });
    if (!here) {
      for (const l of a?.lairs ?? []) if (near(l)) marks.push({ x: l.x + 0.5, y: l.y + 0.5, icon: '🕳️', label: 'Lối vào ổ' });
      for (const l of a?.locations ?? []) if (l.hidden && near(l) && !this.game.explore.knows(p, l.id)) marks.push({ x: l.x, y: l.y, icon: '❔', label: 'Nơi ẩn' });
    }
    if (!marks.length) return 'Trong 25 ô không có gì bị giấu';
    this.game.send(s, { t: 'sense', v: { sec: 30, marks: marks.slice(0, 40) } });
    return '';
  }

  private soulGuide(s: Session, p: Player): string {
    if (p.dungeon) return 'Hãy ra ngoài trời trước';
    const l = layerAt(p.x, p.y);
    const q = this.game.quests
      .activeViews(p)
      .filter((v) => v.tx !== undefined && v.ty !== undefined && layerAt(v.tx, v.ty) === l)
      .sort((x, y) => Math.hypot(x.tx! - p.x, x.ty! - p.y) - Math.hypot(y.tx! - p.x, y.ty! - p.y))[0];
    if (!q) return `Không có nhiệm vụ nào có nơi đã biết ở ${l ? LAYERS[l].name : 'đây'}`;
    const to = { x: q.tx! + 0.5, y: q.ty! + 0.5 };
    const path = this.findPath(p, to) ?? [{ x: p.x, y: p.y }, to];
    this.game.send(s, { t: 'sense', v: { sec: 60, marks: [{ ...to, icon: '🕊️', label: q.targetName ?? q.title }], path } });
    return '';
  }

  /** Way on foot (breadth first, 8 directions, no corner cutting), thinned; toward the nearest reached tile when the end is out of reach. */
  private findPath(p: Player, to: Pt): Pt[] | null {
    const w = this.game.world;
    const mover = moverOf(p);
    const x0 = Math.max(0, Math.floor(Math.min(p.x, to.x) - PATH_BOX / 2));
    const y0 = Math.max(0, Math.floor(Math.min(p.y, to.y) - PATH_BOX / 2));
    const x1 = Math.min(w.w - 1, Math.min(x0 + 420, Math.floor(Math.max(p.x, to.x) + PATH_BOX / 2)));
    const y1 = Math.min(w.h - 1, Math.min(y0 + 420, Math.floor(Math.max(p.y, to.y) + PATH_BOX / 2)));
    const W = x1 - x0 + 1;
    const H = y1 - y0 + 1;
    const from = new Int32Array(W * H).fill(-1);
    const free = (x: number, y: number) => x >= x0 && y >= y0 && x <= x1 && y <= y1 && !tileBlocked(w, x, y, false, mover);
    const start = (Math.floor(p.y) - y0) * W + Math.floor(p.x) - x0;
    if (start < 0 || start >= from.length) return null;
    from[start] = start;
    const q = [start];
    const ex = Math.floor(to.x);
    const ey = Math.floor(to.y);
    let best = start;
    let bd = Infinity;
    for (let k = 0; k < q.length; k++) {
      const c = q[k]!;
      const x = (c % W) + x0;
      const y = Math.floor(c / W) + y0;
      const d = Math.hypot(x - ex, y - ey);
      if (d < bd) {
        bd = d;
        best = c;
        if (d < 1.5) break;
      }
      for (const [dx, dy] of DIRS) {
        const n = c + dy * W + dx;
        if (!free(x + dx, y + dy) || from[n] !== -1 || (dx && dy && (!free(x + dx, y) || !free(x, y + dy)))) continue;
        from[n] = c;
        q.push(n);
      }
    }
    if (best === start) return null;
    const out: Pt[] = [];
    for (let c = best; c !== start; c = from[c]!) out.push({ x: (c % W) + x0 + 0.5, y: Math.floor(c / W) + y0 + 0.5 });
    out.push({ x: p.x, y: p.y });
    out.reverse();
    const step = Math.max(2, Math.ceil(out.length / 150));
    return out.filter((_, i) => i % step === 0 || i === out.length - 1);
  }

  // ---------------------------------------------------------------- Tick

  tick(dt: number): void {
    const now = this.now;
    for (const [key, o] of this.on) if (o.until <= now) this.on.delete(key);
    if (this.barriers.length) this.barriers = this.barriers.filter((b) => b.until > now);
    if (this.decoys.length) this.decoys = this.decoys.filter((d) => d.until > now);
    for (const b of this.barriers) this.holdBack(b);
    for (const d of this.decoys) {
      const map = d.zone ? this.game.dungeons.monstersOf(d.zone) : this.game.monsters;
      const col = this.mapOfZone(d.zone);
      for (const id of d.ids) {
        const m = map?.get(id);
        if (!m || !col) continue;
        const r = Math.hypot(d.x - m.x, d.y - m.y);
        if (r < 0.9) continue;
        const v = MONSTERS[m.kind].speed * dt;
        const res = moveCircle(col, m.x, m.y, ((d.x - m.x) / r) * v, ((d.y - m.y) / r) * v, monsterRadius(m.kind), true);
        m.x = res.x;
        m.y = res.y;
        m.a = Math.atan2(d.y - m.y, d.x - m.x);
      }
    }
    // The sun lantern finds what hides.
    for (const p of this.game.allPlayers()) {
      if (p.dead || p.gods.blessing !== 'sun_lantern') continue;
      for (const m of monstersOfPlayer(this.game, p).values()) if (m.hidden && Math.hypot(m.x - p.x, m.y - p.y) <= 6) m.hidden = false;
    }
  }

  private mapOfZone(zone: string | undefined) {
    return zone ? this.game.dungeons.zoneMap(zone) : this.game.world;
  }

  private holdBack(b: Barrier): void {
    const map = b.zone ? this.game.dungeons.monstersOf(b.zone) : this.game.monsters;
    const col = this.mapOfZone(b.zone);
    if (!map || !col) return;
    const push = (m: Monster, dx: number, dy: number) => {
      const res = moveCircle(col, m.x, m.y, dx, dy, Math.min(0.45, monsterRadius(m.kind)), true);
      m.x = res.x;
      m.y = res.y;
    };
    for (const m of map.values()) {
      if (isBossKind(m.kind)) continue;
      if (b.circle) {
        const d = Math.hypot(m.x - b.circle.x, m.y - b.circle.y);
        const r = b.circle.r + monsterRadius(m.kind);
        if (d < r && d > 0.01) push(m, ((m.x - b.circle.x) / d) * (r - d), ((m.y - b.circle.y) / d) * (r - d));
        continue;
      }
      const { a, b: e } = b.wall!;
      const len = Math.hypot(e.x - a.x, e.y - a.y) || 1;
      const ux = (e.x - a.x) / len;
      const uy = (e.y - a.y) / len;
      const along = (m.x - a.x) * ux + (m.y - a.y) * uy;
      const off = (m.x - a.x) * -uy + (m.y - a.y) * ux;
      if (along < -0.3 || along > len + 0.3) {
        b.side.delete(m.id);
        continue;
      }
      const side = b.side.get(m.id) ?? (off >= 0 ? 1 : -1);
      b.side.set(m.id, side);
      const need = 0.4 + monsterRadius(m.kind);
      if (off * side < need) push(m, -uy * (side * need - off), ux * (side * need - off));
    }
  }

  // ---------------------------------------------------------------- Helpers

  private teleport(s: Session, p: Player, x: number, y: number): void {
    p.x = x;
    p.y = y;
    p.lastPosAt = performance.now();
    this.game.send(s, { t: 'correct', x, y });
  }

  private fx(p: Player, kind: 'zone' | 'burst' | 'pull' | 'dash' | 'aura' | 'telegraph' | 'summon' | 'roots' | 'heal_area', x: number, y: number, o: { r?: number; dur?: number; x2?: number; y2?: number; skin?: SkillFx }): void {
    this.game.sendNear(x, y, { t: 'fx', kind, x: round2(x), y: round2(y), ...o }, zoneOf(p));
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const ELEMENT_NAMES: Record<string, string> = { physical: 'lưỡi thép', fire: 'lửa', ice: 'băng', lightning: 'sét', holy: 'ánh sáng thánh', shadow: 'bóng tối', poison: 'độc', nature: 'sức mạnh của rừng' };

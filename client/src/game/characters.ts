/**
 * Characters for the isometric view: pixel-art sprites (RPG overhaul 2026-12-18; vector rigs before).
 *
 * Players and monsters are posed 3D rigs rasterized into small pixel sprites (art/raster.ts, art/human.ts,
 * art/monsters.ts) per (look, class, armor tier, held weapon, direction, animation, frame), cached with an LRU
 * (art/cache.ts), and drawn scaled up without smoothing at pixel-snapped positions. Around the sprite this file adds
 * the per-frame things: cast glow, auras (boss, enrage, phase 3, elite / champion), weapon rarity glow, hurt flash,
 * status visuals (poison, bleed, burn, stun, root, slow, marked, taunted, guard / iron, rage, counter, evade, focus,
 * regen, spirit), hidden ambushers, minions.
 *
 * Drawing is in device px: the caller passes the projected foot point (ax, ay) and the renderer scale s (device px per
 * view unit) and leaves ctx at the identity transform. Steady state allocates nothing per frame.
 */
import { CLASSES, CLASS_IDS, MONSTERS, MONSTER_TIERS, NPC_ROLES, RARITIES, milestoneAt, SKILLS, randomLook, weaponStats } from '../../../shared/index';
import type { ClassId, ItemId, Look, MonsterKind, NpcRole, SkillId, StatusId } from '../../../shared/index';
import { eqOf } from '../../../shared/equipment';
import { hashString, rng } from '../util/color';
import { KeyPacker, SpriteCache } from './art/cache';
import { ICON } from './art/icons';
import { HUMAN_FRAMES, WEAPON_KINDS, buildHuman, weaponKind, weaponTier, type HumanAnim, type HumanSpec } from './art/human';
import { MONSTER_FRAMES, buildMonster, monsterScale, type MonsterAnim } from './art/monsters';
import { PPU, hexRgb, packRgb, tintOf, type PixelSprite } from './art/raster';
import type { MonsterView, PlayerView } from './entities';
import { ISO_H, ISO_LIFT, ISO_W, dir8, screenDirToWorld } from './iso';

/** View units per sprite pixel (a model unit of height is ISO_LIFT view units, PPU·cos30° sprite px). */
export const VIEW_PER_PX = ISO_LIFT / (Math.cos(Math.PI / 6) * PPU);

/** World facing angles of the 8 screen directions (dir8 index → world angle). */
const DIR_ANGLE: number[] = [];
for (let i = 0; i < 8; i++) {
  const s = (i * Math.PI) / 4;
  const [wx, wy] = screenDirToWorld(Math.cos(s), Math.sin(s));
  DIR_ANGLE.push(Math.atan2(wy, wx));
}

/** Facing snapped to the 8 sprite directions. */
export function snapFacing(a: number): number {
  return DIR_ANGLE[dir8(a)];
}

/** Collects glow positions (eyes, orbs) in device px for the glow drawn over the night layer. */
export interface EyeSink {
  add(x: number, y: number, r: number, rgb: string): void;
}

const CAST_MS = 550;
const DEATH_MS = 650;
const FLASH_MS = 180;

/** Top of each figure above its foot, in tiles (labels, HP bars, pick boxes). */
export const PLAYER_TOP = 1.12;
export const MONSTER_TOP: Record<MonsterKind, number> = {
  zombie: 1.1,
  wolf: 0.78,
  brute: 1.6,
  guardian: 2.4,
  nest_lord: 2.05,
  skeleton: 1.1,
  bat: 1.2,
  dungeon_lord: 2.15,
  corrupted_wolf: 0.9,
  shadow_stalker: 1.12,
  poison_crawler: 0.6,
  necromancer: 1.25,
  rock_golem: 1.4,
  deer: 1.25,
  lair_core: 1.3,
  lair_egg: 1.15,
  lair_totem: 1.7,
};
/** Half width of each figure on screen, in tiles (pick boxes). */
export const MONSTER_HALF_W: Record<MonsterKind, number> = {
  zombie: 0.36,
  wolf: 0.5,
  brute: 0.55,
  guardian: 1.0,
  nest_lord: 0.75,
  skeleton: 0.34,
  bat: 0.45,
  dungeon_lord: 0.8,
  corrupted_wolf: 0.55,
  shadow_stalker: 0.4,
  poison_crawler: 0.5,
  necromancer: 0.38,
  rock_golem: 0.65,
  deer: 0.45,
  lair_core: 0.75,
  lair_egg: 0.5,
  lair_totem: 0.35,
};
/** Flying monsters hover this high (tiles). */
export const FLY_HEIGHT: Partial<Record<MonsterKind, number>> = { bat: 0.72 };

/** Elite / champion monsters are drawn this much bigger. */
export function tierScale(tier: string | undefined): number {
  return tier === 'champion' ? 1.22 : tier === 'elite' ? 1.1 : 1;
}

/** Top of a monster in tiles including its tier size. */
export function monsterTop(kind: MonsterKind, tier?: string): number {
  return MONSTER_TOP[kind] * tierScale(tier);
}

const KIND_IDS = Object.keys(MONSTERS) as MonsterKind[];
const KIND_INDEX = new Map<MonsterKind, number>(KIND_IDS.map((k, i) => [k, i]));
/**
 * Class → sprite-cache key index (0 = no class). Order is CLASS_IDS (round 1 classes keep 1–4); 17 classes need
 * 5 bits in the key (CLASS_KEY_BITS), so a class index never wraps onto another class's cached sprites.
 */
const CLASS_OF_INDEX: (ClassId | null)[] = [null, ...CLASS_IDS];
const CLASS_INDEX: Record<string, number> = Object.fromEntries(CLASS_IDS.map((c, i) => [c, i + 1]));
const CLASS_KEY_BITS = 5;
const HUMAN_ANIM_INDEX: Record<HumanAnim, number> = { idle: 0, walk: 1, run: 2, attack: 3, cast: 4, hurt: 5, death: 6, reach: 7, sleep: 8, sit: 9 };
/** NPC profession → sprite-cache key index (0 = a player). */
const NPC_INDEX = new Map((Object.keys(NPC_ROLES) as NpcRole[]).map((r, i) => [r, i + 1]));
/** Animation length of NPC work swings (hammering, hoeing). */
const NPC_WORK_MS = 620;
/** Worn cloak item → HumanSpec.cloak index (survival 2026-12-18). */
const CLOAK_INDEX: Partial<Record<ItemId, number>> = { warm_cloak: 1, raincoat: 2, winter_coat: 3 };
/** Fishing bobber: distance in front of the player (tiles). */
const BOBBER_DIST = 1.7;
const MONSTER_ANIM_INDEX: Record<MonsterAnim, number> = { idle: 0, move: 1, wind: 2, hurt: 3, death: 4 };
const WEAPON_INDEX = new Map(WEAPON_KINDS.map((w, i) => [w, i]));

const TREE_RGB: Record<string, string> = {
  warrior: '255,150,60',
  ranger: '200,255,110',
  guardian: '120,180,255',
  druid: '120,255,150',
  // round B classes: their CLASSES color
  ...Object.fromEntries(CLASS_IDS.filter((c) => !['warrior', 'ranger', 'guardian', 'druid'].includes(c)).map((c) => [c, hexRgb(CLASSES[c].color).join(',')])),
};
const COMMON_RGB: Partial<Record<SkillId, string>> = {
  second_wind: '140,230,255',
  emergency_heal: '120,255,150',
  battle_focus: '255,235,120',
};
function skillRgb(id: SkillId): string {
  return COMMON_RGB[id] ?? TREE_RGB[SKILLS[id]?.tree ?? ''] ?? '255,255,255';
}

const ELITE_INK = packRgb(...hexRgb(MONSTER_TIERS.elite.color));
const CHAMPION_INK = packRgb(...hexRgb(MONSTER_TIERS.champion.color));
const RARITY_RGB: string[] = [0, 1, 2, 3, 4, 5].map((r) => hexRgb(RARITIES[r as 0].color).join(','));

/** Equipment tier 1..10 of a worn item for its look, 0 = none. */
function eqTier(item: ItemId | null | undefined): number {
  return eqOf(item)?.tier ?? 0;
}

/** Look used for characters without one (before the overhaul): stable per name. */
const fallbackLooks = new Map<string, Look>();
function lookOf(name: string, look: Look | undefined): Look {
  if (look) return look;
  let l = fallbackLooks.get(name);
  if (!l) {
    l = randomLook(rng(hashString(name)));
    fallbackLooks.set(name, l);
  }
  return l;
}

/** Per-entity animation memory (walk phase, last sprite as a fallback while the build budget is spent). */
interface Anim {
  ph: number;
  t: number;
  last: PixelSprite | null;
}

const statusHas = (st: StatusId[] | undefined, id: StatusId): boolean => !!st && st.includes(id);

// ---------------------------------------------------------------- figures

export class Figures {
  private readonly humans = new SpriteCache();
  private readonly monsters = new SpriteCache();
  private readonly keys = new KeyPacker();
  private readonly anims = new WeakMap<object, Anim>();
  private eyeSink: EyeSink | null = null;
  private frameId = 0;
  private readonly spec: HumanSpec = { cls: null, body: 'm', skin: 0, hair: 0, hairColor: 0, tier: 0, weapon: 'none', wt: 1, shield: 0, cloak: 0, npc: null };

  /** Glow sink for the night: set before a frame's figures, null to skip. Also starts a new frame (build budget). */
  setEyes(sink: EyeSink | null): void {
    this.eyeSink = sink;
    this.frameId++;
    this.humans.tick(this.frameId);
    this.monsters.tick(this.frameId);
  }

  private anim(o: object): Anim {
    let a = this.anims.get(o);
    if (!a) {
      a = { ph: (hashString(String((o as { id?: string }).id ?? '')) % 628) / 100, t: -1, last: null };
      this.anims.set(o, a);
    }
    return a;
  }

  /** Walk phase (radians), advanced by the ground speed. */
  private stride(a: Anim, speed: number, now: number, perTile: number): number {
    const dt = a.t < 0 ? 0 : Math.min(0.1, Math.max(0, (now - a.t) / 1000));
    a.t = now;
    a.ph += dt * speed * perTile;
    return a.ph;
  }

  private humanSprite(spec: HumanSpec, dir: number, anim: HumanAnim, frame: number, force: boolean): PixelSprite | null {
    const key = this.keys
      .reset()
      .add(CLASS_INDEX[spec.cls ?? ''] ?? 0, CLASS_KEY_BITS)
      .add(spec.body === 'f' ? 1 : 0, 1)
      .add(spec.skin, 3)
      .add(spec.hair, 3)
      .add(spec.hairColor, 3)
      .add(spec.tier, 4)
      .add(WEAPON_INDEX.get(spec.weapon) ?? 0, 5)
      .add(spec.wt ?? 1, 4)
      .add(spec.shield ?? 0, 4)
      .add(dir, 3)
      .add(HUMAN_ANIM_INDEX[anim], 4)
      .add(frame, 3)
      .add(spec.cloak ?? 0, 2)
      .add(spec.npc ? (NPC_INDEX.get(spec.npc) ?? 0) : 0, 4).key;
    const hit = this.humans.lookup(key);
    if (hit) return hit;
    if (!this.humans.allowBuild(force)) return null;
    const sp = buildHuman(spec, dir, anim, frame);
    this.humans.store(key, sp);
    return sp;
  }

  private monsterSprite(kind: MonsterKind, dir: number, anim: MonsterAnim, frame: number, phase: number, tier: string | undefined, force: boolean): PixelSprite | null {
    const ti = tier === 'elite' ? 1 : tier === 'champion' ? 2 : 0;
    const key = this.keys
      .reset()
      .add(KIND_INDEX.get(kind) ?? 0, 5)
      .add(ti, 2)
      .add(phase, 2)
      .add(dir, 3)
      .add(MONSTER_ANIM_INDEX[anim], 3)
      .add(frame, 3).key;
    const hit = this.monsters.lookup(key);
    if (hit) return hit;
    if (!this.monsters.allowBuild(force)) return null;
    const sp = buildMonster(kind, dir, anim, frame, phase, ti === 1 ? ELITE_INK : ti === 2 ? CHAMPION_INK : 0);
    this.monsters.store(key, sp);
    return sp;
  }

  /**
   * A player at device px foot (ax, ay), renderer scale s (device px per view unit); ctx at the identity transform.
   * (ax, ay, s omitted = legacy call with ctx already at setTransform(s, 0, 0, s, foot): not supported any more, the
   * renderer always passes them.)
   */
  drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerView, now: number, ax = 0, ay = 0, s = 64, bob?: { ok: boolean; x: number; y: number }): void {
    const st = p.state;
    const a = this.anim(p);
    const dead = !!st.dead;
    const spec = this.spec;
    const look = lookOf(st.name, st.look);
    spec.cls = st.cls ?? null;
    spec.body = look.body;
    spec.skin = look.skin;
    spec.hair = look.hair;
    spec.hairColor = look.hairColor;
    spec.tier = eqTier(st.armor);
    spec.shield = eqTier(st.offhand);
    const held = st.held ?? null;
    const sleeping = !dead && !!st.sleep;
    const fishing = !dead && !sleeping && !!st.fish;
    const act = p.npc?.act ?? null;
    spec.npc = p.npc?.role ?? null;
    spec.weapon = sleeping ? 'none' : fishing ? 'rod' : weaponKind(held);
    spec.wt = spec.weapon === 'none' || spec.weapon === 'rod' ? 1 : weaponTier(held);
    spec.cloak = st.cloak ? (CLOAK_INDEX[st.cloak] ?? 0) : 0;
    if (act && !dead) {
      if (act === 'hammer') spec.weapon = 'mallet';
      else if (act === 'farm') spec.weapon = 'hoe';
      else if (act === 'carry') spec.weapon = 'sack';
      else if (act === 'sit') spec.weapon = 'none';
    }
    if (dead && p.npc) spec.weapon = 'none';
    if (act) spec.wt = 1;
    const dir = dir8(p.a);
    const speed = dead ? 0 : p.speed;
    const ph = this.stride(a, speed, now, 3.6);
    const animMs = act === 'hammer' || act === 'farm' ? NPC_WORK_MS : weaponStats(held).animMs;
    const se = now - p.swingAt;
    const ce = now - p.castAt;
    const fe = now - p.flashAt;
    const hurt = fe >= 0 && fe < FLASH_MS ? 1 - fe / FLASH_MS : 0;
    let anim: HumanAnim;
    let frame: number;
    let deathE = 0;
    if (dead) {
      anim = 'death';
      deathE = p.deadAt > 0 ? Math.min(1, (now - p.deadAt) / DEATH_MS) : 1;
      frame = Math.min(HUMAN_FRAMES.death - 1, Math.floor(deathE * HUMAN_FRAMES.death));
    } else if (sleeping) {
      anim = 'sleep';
      frame = Math.floor(now / 1100 + a.ph) % HUMAN_FRAMES.sleep;
    } else if (p.castSkill && ce >= 0 && ce < CAST_MS) {
      anim = 'cast';
      frame = Math.floor((ce / CAST_MS) * HUMAN_FRAMES.cast) % HUMAN_FRAMES.cast;
    } else if (se >= 0 && se < Math.max(160, animMs)) {
      anim = spec.weapon === 'item' ? 'reach' : 'attack';
      const n = HUMAN_FRAMES[anim];
      frame = Math.min(n - 1, Math.floor((se / Math.max(160, animMs)) * n));
    } else if (p.charge !== undefined) {
      // Holding a charge weapon: the drawn bow / the raised greatsword, until the blow falls.
      anim = 'attack';
      frame = spec.weapon === 'bow' && p.charge > 0.3 ? Math.min(HUMAN_FRAMES.attack - 1, Math.floor(HUMAN_FRAMES.attack * 0.45)) : 0;
    } else if (hurt > 0.35) {
      anim = 'hurt';
      frame = 0;
    } else if (speed > 0.3) {
      anim = speed > (p.npc ? 2.3 : 2.9) ? 'run' : 'walk';
      const n = HUMAN_FRAMES[anim];
      frame = (((Math.floor((ph / (Math.PI * 2)) * n) % n) + n) % n);
    } else if (act === 'sit') {
      anim = 'sit';
      frame = Math.floor(now / 1100 + a.ph) % HUMAN_FRAMES.sit;
    } else {
      anim = 'idle';
      frame = Math.floor((now / 420 + a.ph) % HUMAN_FRAMES.idle);
    }
    const sp = this.humanSprite(spec, dir, anim, frame, !a.last) ?? a.last;
    if (!sp) return;
    a.last = sp;
    const d = s * VIEW_PER_PX;
    const sts = st.st;

    // --- under the figure
    ctx.setTransform(s, 0, 0, s, ax, ay);
    if (!dead && !p.npc && milestoneAt(st.level ?? 1).aura) levelAura(ctx, now);
    if (!dead && st.guard) guardRing(ctx, now);
    if (!dead && sts) underStatus(ctx, sts, now, 0.3);
    const casting = !dead && p.castSkill && ce >= 0 && ce < CAST_MS ? ce / CAST_MS : -1;
    if (casting >= 0 && p.castSkill) castGlow(ctx, skillRgb(p.castSkill), casting, now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // --- the sprite
    const x = Math.round(ax - sp.ox * d);
    const y = Math.round(ay - sp.oy * d);
    const w = Math.round(sp.w * d);
    const h = Math.round(sp.h * d);
    ctx.imageSmoothingEnabled = false;
    const alpha0 = ctx.globalAlpha;
    if (dead && !p.npc) ctx.globalAlpha = alpha0 * (0.85 - 0.3 * deathE);
    if (!dead && statusHas(sts, 'evade')) {
      // afterimages
      ctx.globalAlpha = alpha0 * 0.25;
      ctx.drawImage(tintOf(sp, '#cfe8ff'), x - Math.round(4 * d), y, w, h);
      ctx.globalAlpha = alpha0 * 0.15;
      ctx.drawImage(tintOf(sp, '#cfe8ff'), x - Math.round(8 * d), y, w, h);
      ctx.globalAlpha = alpha0;
    }
    ctx.drawImage(sp.c, x, y, w, h);
    if (hurt > 0) {
      ctx.globalAlpha = alpha0 * 0.7 * hurt;
      ctx.drawImage(tintOf(sp, '#ff3a2a'), x, y, w, h);
    }
    if (!dead && sts) tintStatus(ctx, sp, sts, x, y, w, h, alpha0, now);
    ctx.globalAlpha = alpha0;

    // --- glows: weapon rarity, staff orb, cast sparks
    if (!dead) {
      const wr = st.wr ?? 0;
      if (wr > 0 && sp.pts?.tip && sp.pts.grip) rarityGlow(ctx, x, y, d, sp.pts.grip, sp.pts.tip, RARITY_RGB[wr] ?? '255,255,255', wr, now);
      this.glows(ctx, sp, x, y, d, anim === 'cast' || anim === 'attack' ? 1.5 : 1);
      if (casting >= 0 && p.castSkill && sp.pts) castSparks(ctx, sp, x, y, d, skillRgb(p.castSkill), casting, now);
      if (sts) overStatus(ctx, sts, ax, ay, s, d, PLAYER_TOP, now, hashString(p.id));
      if (sleeping) sleepBubbles(ctx, ax, ay, s, d, now, a.ph);
      if (fishing && anim === 'idle' && sp.pts?.tip) fishLine(ctx, x + sp.pts.tip[0] * d, y + sp.pts.tip[1] * d, ax, ay, s, d, p.a, now, a.ph, bob);
    }
    ctx.imageSmoothingEnabled = true;
  }

  /** Additive glow of a sprite's emissive points; also hands them to the night eye sink. */
  private glows(ctx: CanvasRenderingContext2D, sp: PixelSprite, x: number, y: number, d: number, boost: number): void {
    const g = sp.glow;
    if (!g.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0, j = 0; i < g.length; i += 3, j++) {
      const gx = x + g[i] * d;
      const gy = y + g[i + 1] * d;
      const r = g[i + 2] * d * boost;
      const rgb = sp.glowRgb[j];
      ctx.fillStyle = `rgba(${rgb},0.16)`;
      ctx.beginPath();
      ctx.arc(gx, gy, r * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(${rgb},0.22)`;
      ctx.beginPath();
      ctx.arc(gx, gy, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      this.eyeSink?.add(gx, gy, Math.max(1, r * 0.35), rgb);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /**
   * A monster at device px foot (ax, ay), scale s; ctx at the identity transform. dying: 0..1 death progress (the
   * renderer's dying list), −1 alive. ex/ey are kept for the old signature (same as ax/ay).
   */
  drawMonster(ctx: CanvasRenderingContext2D, m: MonsterView, now: number, dying: number, ax: number, ay: number, s: number): void {
    const st = m.state;
    const kind = st.kind;
    const def = MONSTERS[kind];
    if (!def) return;
    if (kind === 'lair_core' || kind === 'lair_egg' || kind === 'lair_totem') {
      drawLairTarget(ctx, kind, now, dying, now - m.flashAt, ax, ay, s, m.id);
      return;
    }
    const a = this.anim(m);
    const fe = now - m.flashAt;
    const hurt = fe >= 0 && fe < 150 ? 1 - fe / 150 : 0;
    const wind = st.wind !== undefined && st.wind > 0 && dying < 0;
    const speed = dying >= 0 ? 0 : m.speed;
    const perTile = kind === 'wolf' || kind === 'corrupted_wolf' ? 3.2 : kind === 'poison_crawler' ? 4.5 : kind === 'deer' ? 2.6 : 3.0;
    const ph = this.stride(a, speed, now, perTile);
    const dir = dir8(m.a);
    const boss = !!(def.boss || def.nestBoss || def.dungeonBoss);
    const phase = boss ? Math.max(1, Math.min(3, st.phase ?? 1)) : 1;
    let anim: MonsterAnim;
    let frame: number;
    if (dying >= 0) {
      anim = 'death';
      frame = Math.min(MONSTER_FRAMES.death - 1, Math.floor(dying * MONSTER_FRAMES.death));
    } else if (wind) {
      anim = 'wind';
      frame = Math.min(MONSTER_FRAMES.wind - 1, Math.floor((now - m.windAt) / 110));
    } else if (hurt > 0.4) {
      anim = 'hurt';
      frame = 0;
    } else if (kind === 'bat') {
      anim = 'move';
      frame = Math.floor(now / 55 + a.ph) % MONSTER_FRAMES.move;
    } else if (speed > 0.25) {
      anim = 'move';
      const n = MONSTER_FRAMES.move;
      frame = ((Math.floor((ph / (Math.PI * 2)) * n) % n) + n) % n;
    } else {
      anim = 'idle';
      frame = Math.floor((now / 380 + a.ph) % MONSTER_FRAMES.idle);
    }
    const sp = this.monsterSprite(kind, dir, anim, frame, phase, st.tier, !a.last) ?? a.last;
    if (!sp) return;
    a.last = sp;
    const ts = tierScale(st.tier);
    const d = s * VIEW_PER_PX * ts;
    const half = MONSTER_HALF_W[kind] * ts;
    const enraged = !!st.enraged && dying < 0;
    const hidden = !!st.hide && dying < 0;
    const alpha0 = ctx.globalAlpha;

    // --- under: auras
    if (!hidden) {
      ctx.setTransform(s, 0, 0, s, ax, ay);
      if (enraged) rageAura(ctx, half, now);
      else if (boss) bossAura(ctx, kind, half, now);
      if (boss && phase >= 3 && dying < 0) phaseAura(ctx, kind, half, now);
      if (st.tier && dying < 0) tierAura(ctx, st.tier, half, now);
      if (st.st && dying < 0) underStatus(ctx, st.st, now, half);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    // --- sprite
    let x = Math.round(ax - sp.ox * d);
    const y = Math.round(ay - sp.oy * d);
    const w = Math.round(sp.w * d);
    const h = Math.round(sp.h * d);
    ctx.imageSmoothingEnabled = false;
    if (hidden) {
      // ambusher not revealed: a faint shimmer only
      const sh = Math.sin(now * 0.004 + a.ph);
      x += Math.round(sh * 1.5 * d);
      ctx.globalAlpha = alpha0 * (0.07 + 0.05 * (0.5 + 0.5 * Math.sin(now * 0.007 + a.ph)));
      ctx.drawImage(tintOf(sp, '#b8a8ff'), x, y, w, h);
      ctx.globalAlpha = alpha0;
      ctx.imageSmoothingEnabled = true;
      return;
    }
    let alpha = alpha0;
    if (dying >= 0) alpha *= Math.max(0, 1 - dying * dying);
    if (st.minion) alpha *= 0.82;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, x, y, w, h);
    if (st.minion) {
      ctx.globalAlpha = alpha * 0.35;
      ctx.drawImage(tintOf(sp, '#1a0a2a'), x, y, w, h);
    }
    if (hurt > 0) {
      ctx.globalAlpha = alpha * 0.75 * hurt;
      ctx.drawImage(tintOf(sp, '#ffffff'), x, y, w, h);
    } else if (enraged) {
      ctx.globalAlpha = alpha * (0.14 + 0.1 * Math.sin(now * 0.012));
      ctx.drawImage(tintOf(sp, '#ff1e14'), x, y, w, h);
    }
    if (st.st && dying < 0) tintStatus(ctx, sp, st.st, x, y, w, h, alpha, now);
    ctx.globalAlpha = alpha0;
    if (dying >= 0) {
      ctx.imageSmoothingEnabled = true;
      return;
    }

    // --- over: wind-up glint, glows (eyes register for the night), statuses, champion embers
    if (wind && sp.pts?.hit) {
      ctx.setTransform(s, 0, 0, s, 0, 0);
      glint(ctx, (x + sp.pts.hit[0] * d) / s, (y + sp.pts.hit[1] * d) / s, 0.16 * Math.max(0.6, monsterScale(kind) * 0.6), now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    this.glows(ctx, sp, x, y, d, 1);
    if (st.tier === 'champion') embers(ctx, ax, ay, s, half, MONSTER_TOP[kind] * ts, now, hashString(m.id));
    if (st.st) overStatus(ctx, st.st, ax, ay, s, d, MONSTER_TOP[kind] * ts, now, hashString(m.id));
    ctx.imageSmoothingEnabled = true;
  }
}

// ---------------------------------------------------------------- preview (class picker, character panel)

const previewFigures = { cache: new SpriteCache(), keys: new KeyPacker() };

/**
 * Draws one character centered on `canvas` (transparent background) at a large integer pixel scale, with a soft
 * shadow. Call every animation frame with t = performance.now() (or any ms clock) to animate.
 * held: undefined = the class's starter weapon, null = empty hands.
 */
export function drawPreview(
  canvas: HTMLCanvasElement,
  opts: { cls: ClassId | null; look: Look; armor?: ItemId | null; held?: ItemId | null; shield?: ItemId | null; anim?: 'idle' | 'walk' | 'attack' | 'cast'; dir?: number; t: number; cloak?: ItemId | null },
): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const held = opts.held === undefined ? (opts.cls ? (CLASSES[opts.cls].starter[0] ?? null) : null) : opts.held;
  const anim: HumanAnim = opts.anim ?? 'idle';
  const n = HUMAN_FRAMES[anim];
  const msPerFrame = anim === 'idle' ? 420 : anim === 'walk' ? 110 : anim === 'attack' ? 90 : 140;
  const frame = Math.floor(opts.t / msPerFrame) % n;
  const dir = (((opts.dir ?? 1) % 8) + 8) % 8;
  const spec: HumanSpec = {
    cls: opts.cls,
    body: opts.look.body,
    skin: opts.look.skin,
    hair: opts.look.hair,
    hairColor: opts.look.hairColor,
    tier: eqTier(opts.armor),
    weapon: weaponKind(held),
    wt: weaponTier(held),
    shield: eqTier(opts.shield),
    cloak: opts.cloak ? (CLOAK_INDEX[opts.cloak] ?? 0) : 0,
  };
  const key = previewFigures.keys
    .reset()
    .add(CLASS_INDEX[spec.cls ?? ''] ?? 0, CLASS_KEY_BITS)
    .add(spec.body === 'f' ? 1 : 0, 1)
    .add(spec.skin, 3)
    .add(spec.hair, 3)
    .add(spec.hairColor, 3)
    .add(spec.tier, 4)
    .add(WEAPON_INDEX.get(spec.weapon) ?? 0, 5)
    .add(spec.wt ?? 1, 4)
    .add(spec.shield ?? 0, 4)
    .add(dir, 3)
    .add(HUMAN_ANIM_INDEX[anim], 4)
    .add(frame, 3)
    .add(spec.cloak ?? 0, 2).key;
  let sp = previewFigures.cache.lookup(key);
  if (!sp) {
    sp = buildHuman(spec, dir, anim, frame);
    previewFigures.cache.store(key, sp);
  }
  const W = canvas.width;
  const H = canvas.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  // The idle figure is about 34 × 50 px plus its weapon: fit ~44 × 66 px.
  const k = Math.max(1, Math.floor(Math.min(W / 44, H / 66)));
  const fx = Math.round(W / 2);
  const fy = Math.round(H - Math.max(4, H * 0.08));
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath();
  g.ellipse(fx, fy, 15 * k, 5 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.imageSmoothingEnabled = false;
  g.drawImage(sp.c, fx - sp.ox * k, fy - sp.oy * k, sp.w * k, sp.h * k);
  if (anim === 'cast' && opts.cls) {
    const rgb = TREE_RGB[opts.cls];
    g.globalCompositeOperation = 'lighter';
    const e = (opts.t % 1000) / 1000;
    g.strokeStyle = `rgba(${rgb},${(0.7 * Math.sin(e * Math.PI)).toFixed(3)})`;
    g.lineWidth = k;
    g.beginPath();
    g.ellipse(fx, fy, (10 + 14 * e) * k, (4 + 5 * e) * k, 0, 0, Math.PI * 2);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  for (let i = 0, j = 0; i < sp.glow.length; i += 3, j++) {
    const gx = fx + (sp.glow[i] - sp.ox) * k;
    const gy = fy + (sp.glow[i + 1] - sp.oy) * k;
    const r = sp.glow[i + 2] * k;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(${sp.glowRgb[j]},0.22)`;
    g.beginPath();
    g.arc(gx, gy, r * 1.4, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
}

// ---------------------------------------------------------------- effects around figures

/** Cast ring under the caster (view units around the foot). */
function castGlow(ctx: CanvasRenderingContext2D, rgb: string, e: number, now: number): void {
  const a = Math.sin(e * Math.PI);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, ISO_H / ISO_W);
  const r = 0.45 + e * 0.35;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${(0.45 * a).toFixed(3)})`);
  g.addColorStop(0.7, `rgba(${rgb},${(0.2 * a).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.strokeStyle = `rgba(${rgb},${(0.8 * a).toFixed(3)})`;
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, now * 0.004, now * 0.004 + Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();
}

/** Pixel sparks rising around the caster's hands (device px). */
function castSparks(ctx: CanvasRenderingContext2D, sp: PixelSprite, x: number, y: number, d: number, rgb: string, e: number, now: number): void {
  const pts = sp.pts!;
  ctx.globalCompositeOperation = 'lighter';
  const px = Math.max(1, Math.round(d));
  for (const h of [pts.hand, pts.lhand]) {
    if (!h) continue;
    const hx = x + h[0] * d;
    const hy = y + h[1] * d;
    const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 9 * d);
    g.addColorStop(0, `rgba(${rgb},${(0.85 * (1 - e)).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(hx - 9 * d, hy - 9 * d, 18 * d, 18 * d);
    ctx.fillStyle = `rgba(${rgb},${(1 - e).toFixed(3)})`;
    for (let i = 0; i < 4; i++) {
      const a = now * 0.006 + i * 1.7;
      const rr = (3 + 5 * ((e + i * 0.25) % 1)) * d;
      ctx.fillRect(Math.round(hx + Math.cos(a) * rr), Math.round(hy - ((e * 10 + i * 3) % 10) * d + Math.sin(a) * rr * 0.4), px, px);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** Weapon rarity glow along grip → tip (device px), pulsing; epic+ sparkles. */
function rarityGlow(ctx: CanvasRenderingContext2D, x: number, y: number, d: number, grip: [number, number], tip: [number, number], rgb: string, r: number, now: number): void {
  const gx = x + grip[0] * d;
  const gy = y + grip[1] * d;
  const tx = x + tip[0] * d;
  const ty = y + tip[1] * d;
  const p = 0.65 + 0.35 * Math.sin(now * 0.005);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(${rgb},${(0.16 * p + 0.04 * r).toFixed(3)})`;
  ctx.lineWidth = (3 + r) * d;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.strokeStyle = `rgba(${rgb},${(0.3 * p).toFixed(3)})`;
  ctx.lineWidth = 1.5 * d;
  ctx.stroke();
  if (r >= 3) {
    const px = Math.max(1, Math.round(d));
    ctx.fillStyle = `rgba(${rgb},0.9)`;
    for (let i = 0; i < r - 1; i++) {
      const k = (now * 0.0007 + i / (r - 1)) % 1;
      const sx = gx + (tx - gx) * k + Math.sin(now * 0.01 + i) * 2 * d;
      const sy = gy + (ty - gy) * k - Math.abs(Math.cos(now * 0.008 + i * 2)) * 3 * d;
      ctx.fillRect(Math.round(sx), Math.round(sy), px, px);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function rageAura(ctx: CanvasRenderingContext2D, half: number, now: number): void {
  const p = 0.5 + 0.5 * Math.sin(now * 0.012);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, ISO_H / ISO_W);
  const r = half * 1.5 + 0.15 * p;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(255,40,20,${(0.35 + 0.25 * p).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,20,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

function bossRgb(kind: MonsterKind): string {
  return kind === 'dungeon_lord' ? '150,60,255' : kind === 'guardian' ? '120,230,255' : '210,20,20';
}

function bossAura(ctx: CanvasRenderingContext2D, kind: MonsterKind, half: number, now: number): void {
  const glow = 0.55 + 0.45 * Math.sin(now * 0.005);
  const rgb = bossRgb(kind);
  ctx.save();
  ctx.scale(1, ISO_H / ISO_W);
  const r = half * 1.45;
  const g = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${(0.3 * glow).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

/** Phase 3: strong pulsing aura with rotating rune ring. */
function phaseAura(ctx: CanvasRenderingContext2D, kind: MonsterKind, half: number, now: number): void {
  const rgb = bossRgb(kind);
  const p = 0.5 + 0.5 * Math.sin(now * 0.009);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, ISO_H / ISO_W);
  const r = half * (1.9 + 0.2 * p);
  const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${(0.45 * p + 0.2).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.strokeStyle = `rgba(${rgb},0.75)`;
  ctx.lineWidth = 0.05;
  ctx.setLineDash([0.12, 0.1]);
  ctx.lineDashOffset = -now * 0.0006;
  ctx.beginPath();
  ctx.arc(0, 0, half * 1.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Elite: blue glow under the feet; champion: orange, stronger. */
function tierAura(ctx: CanvasRenderingContext2D, tier: string, half: number, now: number): void {
  const champ = tier === 'champion';
  const rgb = champ ? '255,154,46' : '79,163,255';
  const p = 0.6 + 0.4 * Math.sin(now * 0.006);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, ISO_H / ISO_W);
  const r = half * (champ ? 1.7 : 1.45);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${((champ ? 0.42 : 0.3) * p).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.strokeStyle = `rgba(${rgb},${(0.55 * p).toFixed(3)})`;
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.arc(0, 0, half * 1.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Champion embers rising around the body (device px). */
function embers(ctx: CanvasRenderingContext2D, ax: number, ay: number, s: number, half: number, top: number, now: number, seed: number): void {
  const ic = ICON.ember();
  const k = Math.max(1, Math.round(s * VIEW_PER_PX));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const e = (now * 0.0006 + i / 6 + (seed % 97) / 97) % 1;
    const a = i * 2.4 + seed;
    const ex = ax + Math.cos(a) * half * 0.8 * s * ISO_W;
    const ey = ay - e * top * ISO_LIFT * s * 1.1 + Math.sin(a) * half * 0.3 * s;
    ctx.globalAlpha = 1 - e;
    ctx.drawImage(ic, Math.round(ex), Math.round(ey), ic.width * k, ic.height * k);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** Red four-point glint (monster wind-up), view units. */
function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, now: number): void {
  const p = 0.6 + 0.4 * Math.sin(now * 0.04);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.4);
  g.addColorStop(0, `rgba(255,80,60,${(0.8 * p).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
  const k = r * 0.16;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + k, y - k, x + r, y);
  ctx.quadraticCurveTo(x + k, y + k, x, y + r);
  ctx.quadraticCurveTo(x - k, y + k, x - r, y);
  ctx.quadraticCurveTo(x - k, y - k, x, y - r);
  ctx.fillStyle = `rgba(255,230,210,${p.toFixed(3)})`;
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- status visuals

/** Ground-level status effects (view units around the foot): roots, counter ring, guard / iron ring, rage glow. */
function underStatus(ctx: CanvasRenderingContext2D, st: StatusId[], now: number, half: number): void {
  const r0 = Math.max(0.3, half);
  if (st.includes('rage')) {
    const p = 0.5 + 0.5 * Math.sin(now * 0.014);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.scale(1, ISO_H / ISO_W);
    const r = r0 * 1.5;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(255,60,30,${(0.35 + 0.2 * p).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,30,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  if (st.includes('counter')) {
    ctx.save();
    ctx.scale(1, ISO_H / ISO_W);
    ctx.strokeStyle = `rgba(255,209,102,${(0.6 + 0.3 * Math.sin(now * 0.01)).toFixed(3)})`;
    ctx.lineWidth = 0.05;
    ctx.setLineDash([0.1, 0.07]);
    ctx.lineDashOffset = now * 0.0005;
    ctx.beginPath();
    ctx.arc(0, 0, r0 * 1.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  if (st.includes('guard') || st.includes('iron')) {
    const iron = st.includes('iron');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.scale(1, ISO_H / ISO_W);
    const p = 0.5 + 0.5 * Math.sin(now * 0.006);
    ctx.strokeStyle = iron ? `rgba(200,210,225,${(0.5 + 0.3 * p).toFixed(3)})` : `rgba(122,184,255,${(0.45 + 0.3 * p).toFixed(3)})`;
    ctx.lineWidth = iron ? 0.08 : 0.05;
    ctx.beginPath();
    ctx.arc(0, 0, r0 * 1.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (st.includes('root')) {
    const ic = ICON.vine();
    const px = 0.03;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * r0 * 0.8 * ISO_W;
      const y = Math.sin(a) * r0 * 0.8 * ISO_H;
      const grow = Math.min(1, 0.6 + 0.4 * Math.sin(now * 0.004 + i));
      ctx.drawImage(ic, x - (ic.width * px) / 2, y - ic.height * px * grow, ic.width * px, ic.height * px * grow);
    }
  }
}

/** Colour tints over the sprite: poison green, slow blue, burn orange, iron grey, stun yellow. */
function tintStatus(ctx: CanvasRenderingContext2D, sp: PixelSprite, st: StatusId[], x: number, y: number, w: number, h: number, alpha: number, now: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
  let col: string | null = null;
  let a = 0;
  if (st.includes('poison')) {
    col = '#6adf2a';
    a = 0.22 + 0.12 * pulse;
  } else if (st.includes('burn')) {
    col = '#ff7a1a';
    a = 0.2 + 0.15 * pulse;
  } else if (st.includes('slow')) {
    col = '#6fb4ff';
    a = 0.28;
  } else if (st.includes('iron')) {
    col = '#c8d0dc';
    a = 0.3;
  } else if (st.includes('stun')) {
    col = '#fff6a0';
    a = 0.15 * pulse;
  }
  if (!col) return;
  ctx.globalAlpha = alpha * a;
  ctx.drawImage(tintOf(sp, col), x, y, w, h);
  ctx.globalAlpha = alpha;
}

/** Pixel icons and particles over / around an entity (device px). top: figure height in tiles. */
function overStatus(ctx: CanvasRenderingContext2D, st: StatusId[], ax: number, ay: number, s: number, d: number, top: number, now: number, seed: number): void {
  const k = Math.max(1, Math.round(d));
  const headY = ay - top * ISO_LIFT * s;
  const bodyH = top * ISO_LIFT * s;
  const halfW = 0.25 * s;
  const icon = (c: HTMLCanvasElement, cx: number, cy: number, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.drawImage(c, Math.round(cx - (c.width * k) / 2), Math.round(cy - (c.height * k) / 2), c.width * k, c.height * k);
  };
  if (st.includes('stun')) {
    const ic = ICON.star();
    for (let i = 0; i < 3; i++) {
      const a = now * 0.006 + (i * Math.PI * 2) / 3;
      icon(ic, ax + Math.cos(a) * halfW * 0.9, headY - 2 * k + Math.sin(a) * halfW * 0.3);
    }
  }
  if (st.includes('poison')) {
    const ic = ICON.bubble();
    for (let i = 0; i < 3; i++) {
      const e = (now * 0.0009 + i / 3 + (seed % 7) / 7) % 1;
      icon(ic, ax + Math.sin(i * 2.1 + seed) * halfW * 0.8, ay - bodyH * (0.3 + 0.8 * e), 1 - e);
    }
  }
  if (st.includes('bleed')) {
    const ic = ICON.drop();
    for (let i = 0; i < 2; i++) {
      const e = (now * 0.0012 + i / 2 + (seed % 5) / 5) % 1;
      icon(ic, ax + (i ? 1 : -1) * halfW * 0.4, ay - bodyH * (0.65 - 0.6 * e * e), 1 - e * 0.6);
    }
  }
  if (st.includes('burn')) {
    const ic = Math.floor(now / 120) % 2 ? ICON.flame0() : ICON.flame1();
    for (let i = 0; i < 3; i++) icon(ic, ax + (i - 1) * halfW * 0.6, ay - bodyH * (0.3 + 0.25 * ((i + 1) % 2)), 0.9);
  }
  if (st.includes('regen')) {
    const ic = ICON.sparkle();
    for (let i = 0; i < 3; i++) {
      const e = (now * 0.0008 + i / 3) % 1;
      icon(ic, ax + Math.cos(i * 2.3 + seed) * halfW, ay - bodyH * (0.2 + 0.9 * e), 1 - e);
    }
  }
  if (st.includes('focus')) {
    const ic = ICON.eye();
    icon(ic, ax, headY - 6 * k, 0.75 + 0.25 * Math.sin(now * 0.01));
    const sg = ICON.sparkleGold();
    icon(sg, ax + halfW * 0.6, headY - 9 * k + Math.sin(now * 0.012) * k, 0.8);
  }
  if (st.includes('marked')) {
    const ic = ICON.reticle();
    const p = 1 + 0.12 * Math.sin(now * 0.012);
    ctx.globalAlpha = 0.85;
    const w = ic.width * k * 1.6 * p;
    ctx.drawImage(ic, Math.round(ax - w / 2), Math.round(ay - bodyH * 0.55 - w / 2), Math.round(w), Math.round(w));
  }
  if (st.includes('taunted')) icon(ICON.bang(), ax + halfW * 0.7, headY - 5 * k + Math.sin(now * 0.015) * k, 1);
  if (st.includes('guard') || st.includes('iron')) {
    const ic = ICON.shield();
    icon(ic, ax - halfW * 0.9, ay - bodyH * 0.55 + Math.sin(now * 0.005) * k, 0.55 + 0.25 * Math.sin(now * 0.006));
  }
  if (st.includes('gather_boost')) {
    // Đào sâu (gatherer): a golden pickaxe bobbing over the head and dust motes rising
    icon(ICON.pickGold(), ax - halfW * 0.8, headY - 4 * k + Math.sin(now * 0.01) * k, 0.9);
    const sg = ICON.ember();
    for (let i = 0; i < 3; i++) {
      const e = (now * 0.001 + i / 3 + (seed % 3) / 3) % 1;
      icon(sg, ax + Math.sin(i * 2.7 + seed) * halfW * 0.9, ay - bodyH * (0.05 + 0.5 * e), 1 - e);
    }
  }
  if (st.includes('venom_blade')) {
    // Tẩm độc (assassin): a green blade glyph by the weapon hand, venom dripping from it
    const bx = ax + halfW * 1.05;
    const by = ay - bodyH * 0.5;
    icon(ICON.venomBlade(), bx, by + Math.sin(now * 0.008) * k, 0.95);
    const dr = ICON.venomDrop();
    for (let i = 0; i < 2; i++) {
      const e = (now * 0.0015 + i / 2) % 1;
      icon(dr, bx - 2 * k, by + 4 * k + e * bodyH * 0.45, 1 - e);
    }
  }
  if (st.includes('spirit')) {
    // owl spirit orbiting
    const a = now * 0.0025 + seed;
    const ox = ax + Math.cos(a) * s * 0.45;
    const oy = ay - bodyH * 0.75 + Math.sin(a) * s * 0.14 + Math.sin(now * 0.008) * k * 2;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, 10 * k);
    g.addColorStop(0, 'rgba(184,242,230,0.55)');
    g.addColorStop(1, 'rgba(184,242,230,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.fillRect(ox - 10 * k, oy - 10 * k, 20 * k, 20 * k);
    ctx.globalCompositeOperation = 'source-over';
    // trail
    for (let i = 1; i <= 3; i++) {
      const b = a - i * 0.25;
      ctx.globalAlpha = 0.4 / i;
      ctx.fillStyle = '#c8fff0';
      ctx.fillRect(Math.round(ax + Math.cos(b) * s * 0.45), Math.round(ay - bodyH * 0.75 + Math.sin(b) * s * 0.14), k, k);
    }
    icon(ICON.owl(), ox, oy, 0.95);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- sleep and fishing (survival 2026-12-18)

/** "Z z" bubbles rising from a sleeper (device px). */
function sleepBubbles(ctx: CanvasRenderingContext2D, ax: number, ay: number, s: number, d: number, now: number, ph: number): void {
  const k = Math.max(1, Math.round(d));
  const ic = ICON.zee();
  for (let i = 0; i < 3; i++) {
    const e = (now * 0.00045 + i / 3 + ph * 0.1) % 1;
    const sc = k * (1.1 + 0.9 * e);
    ctx.globalAlpha = e < 0.15 ? e / 0.15 : 1 - (e - 0.15) / 0.85;
    const cx = ax + s * (0.05 + 0.22 * e + 0.05 * Math.sin(e * 9 + i));
    const cy = ay - s * (0.3 + 0.6 * e);
    ctx.drawImage(ic, Math.round(cx - (ic.width * sc) / 2), Math.round(cy - (ic.height * sc) / 2), Math.round(ic.width * sc), Math.round(ic.height * sc));
  }
  ctx.globalAlpha = 1;
}

/** Fishing line from the rod tip (device px) to a bobber on the water (bob: world offset from the renderer; else BOBBER_DIST tiles ahead), with ripples. */
function fishLine(ctx: CanvasRenderingContext2D, tx: number, ty: number, ax: number, ay: number, s: number, d: number, a: number, now: number, ph: number, target?: { ok: boolean; x: number; y: number }): void {
  const k = Math.max(1, Math.round(d));
  const wx = target?.ok ? target.x : Math.cos(a) * BOBBER_DIST;
  const wy = target?.ok ? target.y : Math.sin(a) * BOBBER_DIST;
  const bob = Math.sin(now * 0.004 + ph) * 0.6 * k;
  const bx = ax + ((wx - wy) * ISO_W * s) / 2;
  const by = ay + ((wx + wy) * ISO_H * s) / 2 + bob;
  // line (sagging)
  ctx.strokeStyle = 'rgba(235,235,225,0.75)';
  ctx.lineWidth = Math.max(1, k * 0.5);
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.quadraticCurveTo((tx + bx) / 2, Math.max(ty, by) + 4 * k, bx, by - k);
  ctx.stroke();
  // ripples
  const e = (now * 0.0011 + ph) % 1;
  ctx.strokeStyle = `rgba(220,240,255,${(0.6 * (1 - e)).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, k * 0.6);
  ctx.beginPath();
  ctx.ellipse(bx, by + k, (2 + 6 * e) * k, (1 + 3 * e) * k, 0, 0, Math.PI * 2);
  ctx.stroke();
  // bobber: red over white, pixel blocks
  ctx.fillStyle = '#1a1020';
  ctx.fillRect(Math.round(bx - 2 * k), Math.round(by - 3 * k), 4 * k, 5 * k);
  ctx.fillStyle = '#e83a2a';
  ctx.fillRect(Math.round(bx - k), Math.round(by - 2 * k), 2 * k, 2 * k);
  ctx.fillStyle = '#f4f0e8';
  ctx.fillRect(Math.round(bx - k), Math.round(by), 2 * k, k);
}

// keep the old helpers referenced (rarity colours by index)
void CLASS_OF_INDEX;

/** Protected time (shared/protection.ts): a pale blue ring that breathes (ctx: tiles, foot at the origin). */
function guardRing(ctx: CanvasRenderingContext2D, now: number): void {
  const k = 0.7 + 0.3 * Math.sin(now / 260);
  ctx.save();
  ctx.scale(1, 0.5);
  ctx.fillStyle = `rgba(120,200,255,${(0.2 * k).toFixed(3)})`;
  ctx.strokeStyle = `rgba(190,232,255,${(0.9 * k).toFixed(3)})`;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.arc(0, 0, 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Level-100 milestone: a slow golden ring with four turning points under the feet (ctx: tiles, foot at the origin). */
function levelAura(ctx: CanvasRenderingContext2D, now: number): void {
  const t = now / 1000;
  const k = 0.75 + 0.25 * Math.sin(t * 2);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.75);
  g.addColorStop(0, `rgba(255,120,120,${(0.22 * k).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.scale(1, 0.5);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 0.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,214,120,${(0.75 * k).toFixed(3)})`;
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.arc(0, 0, 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,190,0.95)';
  for (let i = 0; i < 4; i++) {
    const a = t * 0.9 + (i * Math.PI) / 2;
    ctx.fillRect(Math.cos(a) * 0.5 - 0.04, Math.sin(a) * 0.5 - 0.06, 0.08, 0.12);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- lair targets (static objectives)

/** Static lair objective (heart / egg / totem) at foot (ax, ay), s as for the auras (device px per tile). */
function drawLairTarget(ctx: CanvasRenderingContext2D, kind: MonsterKind, now: number, dying: number, flashMs: number, ax: number, ay: number, s: number, id: string): void {
  const u = s; // same units as the auras (tiles)
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) & 1023;
  const t = now / 1000 + seed;
  const a0 = ctx.globalAlpha;
  const fade = dying >= 0 ? Math.max(0, 1 - dying) : 1;
  ctx.save();
  ctx.setTransform(u, 0, 0, u, ax, ay);
  ctx.globalAlpha = a0 * fade;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0, kind === 'lair_totem' ? 0.35 : 0.6, 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (kind === 'lair_core') {
    const p = 1 + 0.06 * Math.sin(t * 3.2);
    // tendrils
    ctx.strokeStyle = '#5a1a2a';
    ctx.lineWidth = 0.08;
    for (let k = 0; k < 6; k++) {
      const an = (k / 6) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(0, -0.1);
      ctx.quadraticCurveTo(Math.cos(an) * 0.5, -0.05 + Math.sin(an) * 0.12, Math.cos(an) * 0.85, Math.sin(an) * 0.25);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(-0.12, -0.75, 0.05, 0, -0.55, 0.65 * p);
    g.addColorStop(0, '#ff7a8a');
    g.addColorStop(0.5, '#a8243a');
    g.addColorStop(1, '#3a0a16');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -0.5, 0.58 * p, 0.52 * p, 0, 0, Math.PI * 2);
    ctx.fill();
    // veins
    ctx.strokeStyle = 'rgba(255,170,190,0.5)';
    ctx.lineWidth = 0.03;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(-0.3 + k * 0.2, -0.85);
      ctx.quadraticCurveTo(-0.2 + k * 0.15, -0.5, -0.25 + k * 0.18, -0.15);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(255,60,90,${(0.2 + 0.15 * Math.sin(t * 3.2)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, -0.5, 0.8 * p, 0.7 * p, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'lair_egg') {
    const wob = Math.sin(t * 2.4) * 0.04;
    ctx.rotate(wob);
    const g = ctx.createRadialGradient(-0.12, -0.8, 0.05, 0, -0.5, 0.6);
    g.addColorStop(0, '#f4ecc8');
    g.addColorStop(0.6, '#b8a870');
    g.addColorStop(1, '#5a4e2a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -1.05);
    ctx.bezierCurveTo(0.42, -1.0, 0.5, -0.1, 0, -0.02);
    ctx.bezierCurveTo(-0.5, -0.1, -0.42, -1.0, 0, -1.05);
    ctx.fill();
    ctx.fillStyle = 'rgba(70,90,40,0.55)';
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      ctx.arc(-0.2 + ((k * 37) % 40) / 100, -0.25 - ((k * 53) % 70) / 100, 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    // something moves inside
    ctx.fillStyle = `rgba(120,200,80,${(0.12 + 0.1 * Math.sin(t * 4)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, -0.5, 0.25, 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // totem: dark pole, glowing runes, a skull on top
    ctx.fillStyle = '#2a2026';
    ctx.fillRect(-0.13, -1.5, 0.26, 1.5);
    ctx.fillStyle = '#3a2e34';
    ctx.fillRect(-0.13, -1.5, 0.08, 1.5);
    ctx.fillStyle = '#d8d0c0';
    ctx.beginPath();
    ctx.arc(0, -1.6, 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1010';
    ctx.fillRect(-0.09, -1.65, 0.06, 0.06);
    ctx.fillRect(0.03, -1.65, 0.06, 0.06);
    const glow = 0.55 + 0.45 * Math.sin(t * 2.6);
    ctx.fillStyle = `rgba(190,80,255,${glow.toFixed(3)})`;
    for (let k = 0; k < 4; k++) {
      const yy = -1.3 + k * 0.3;
      ctx.fillRect(-0.05, yy, 0.1, 0.04);
      ctx.fillRect(-0.02, yy - 0.05, 0.04, 0.14);
    }
    ctx.fillStyle = `rgba(190,80,255,${(0.12 * glow).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, -0.8, 0.45, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (flashMs >= 0 && flashMs < 150) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,255,255,${(0.35 * (1 - flashMs / 150)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, kind === 'lair_totem' ? -0.8 : -0.5, 0.6, kind === 'lair_totem' ? 0.95 : 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = a0;
}

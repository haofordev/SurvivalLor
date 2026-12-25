/**
 * Characters for the isometric view: pixel-art sprites (RPG overhaul 2026-12-18; vector rigs before).
 *
 * Players and monsters are posed 3D rigs rasterized into small pixel sprites (art/raster.ts, art/human.ts,
 * art/monsters.ts) per (look, class, armor tier, held weapon, direction, animation, frame), cached with an LRU
 * (art/cache.ts), and drawn scaled up without smoothing at pixel-snapped positions. Around the sprite this file adds
 * the per-frame things: cast glow, auras (boss, enrage, phase 3, elite / champion), weapon rarity glow, hurt flash,
 * status visuals (poison, bleed, burn, stun, root, slow, marked, taunted, guard / iron, rage, counter, evade, focus,
 * regen, spirit, freeze, weaken, curse, stealth, haste), absorb shield bubble, class aura motes, ascension ring,
 * hidden ambushers, summoned minions.
 *
 * Drawing is in device px: the caller passes the projected foot point (ax, ay) and the renderer scale s (device px per
 * view unit) and leaves ctx at the identity transform. Steady state allocates nothing per frame.
 */
import { ASCENSION, appearanceOf, CLASSES, CLASS_IDS, MINIONS, MONSTERS, MONSTER_TIERS, MOVESET, NPC_ROLES, RARITIES, guardOf, layerRegionAt, milestoneAt, randomLook, weaponStats } from '../../../shared/index';
import type { ClassId, ItemId, Look, MinionKind, MoveAnim, MonsterKind, NpcRole, OutfitArt, SkillFx, StatusId, Wardrobe } from '../../../shared/index';
import { eqId, eqOf } from '../../../shared/equipment';
import { hashString, nameHue, rng } from '../util/color';
import { KeyPacker, SpriteCache } from './art/cache';
import { ICON } from './art/icons';
import { npcLook, type NpcLookIn, npcDress } from './art/npcLook';
import { RACE_FIT, RACE_HALF_W, RACE_TOP } from './art/raceBody';
import { figureStamp } from './art/figure';
import { HUMAN_ANIMS, HUMAN_FRAMES, WEAPON_KINDS, buildHuman, weaponKind, weaponTier, type HumanAnim, type HumanSpec, type WeaponKind } from './art/human';
import { buildMonsterFigure, monsterFigure } from './art/monsterFigure';
import { MONSTER_FRAMES, buildMonster, hasLegacyArt, monsterScale, type MonsterAnim } from './art/monsters';
import { FALLBACK_ART, beastArt, beastFly, beastHalfW, beastLoop, beastScale, beastStride, beastTop, buildBeast, isBossDef } from './art/beasts';
import { MINION_FRAMES, buildMinion, minionHalfW, minionTop, type MinionAnim } from './art/minions';
import { PPU, hexRgb, packRgb, tintOf, type PixelSprite } from './art/raster';
import { SKINS, skinOfSkill, type Skin } from './art/skins';
import { moveCat } from './combat';
import type { ActAnim, MinionView, MonsterView, PlayerView } from './entities';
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

/** Top of a human above the foot, in tiles; every other race by figureTop. */
export const PLAYER_TOP = RACE_TOP.human;
/** Top and half width of a player or NPC in tiles, with ears, horns and halo (labels, HP bars, pick boxes). */
export const figureTop = (look: Look | undefined): number => RACE_TOP[look?.race ?? 'human'] ?? PLAYER_TOP;
export const figureHalfW = (look: Look | undefined): number => RACE_HALF_W[look?.race ?? 'human'] ?? RACE_HALF_W.human;
const LEGACY_TOP: Partial<Record<MonsterKind, number>> = {
  zombie: 1.3,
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
const LEGACY_HALF_W: Partial<Record<MonsterKind, number>> = {
  zombie: 0.42,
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
/** Every kind: the hand-made sprites' numbers, else the bestiary shape box (art/beasts.ts, rework phase 6). */
function allKinds(legacy: Partial<Record<MonsterKind, number>>, beast: (k: MonsterKind) => number, dflt: number): Record<MonsterKind, number> {
  const out = { ...legacy } as Record<MonsterKind, number>;
  for (const k of new Set([...Object.keys(MONSTERS), ...Object.keys(FALLBACK_ART)]) as Set<MonsterKind>) if (out[k] === undefined) out[k] = beastArt(k) ? beast(k) : dflt;
  return out;
}
export const MONSTER_TOP = allKinds(LEGACY_TOP, beastTop, 1.1);
export const MONSTER_HALF_W = allKinds(LEGACY_HALF_W, beastHalfW, 0.4);
/** Flying monsters hover this high (tiles). */
export const FLY_HEIGHT: Partial<Record<MonsterKind, number>> = { bat: 0.72 };
for (const k of Object.keys(FALLBACK_ART) as MonsterKind[]) if (beastFly(k) > 0) FLY_HEIGHT[k] = beastFly(k);
for (const k of Object.keys(MONSTERS) as MonsterKind[]) if (!hasLegacyArt(k) && beastArt(k) && beastFly(k) > 0) FLY_HEIGHT[k] = beastFly(k);

/** Elite / champion monsters are drawn this much bigger. */
export function tierScale(tier: string | undefined): number {
  return tier === 'champion' ? 1.22 : tier === 'elite' ? 1.1 : 1;
}

/** Top of a monster in tiles including its tier size. */
export function monsterTop(kind: MonsterKind, tier?: string): number {
  return (MONSTER_TOP[kind] ?? 1.1) * tierScale(tier);
}

const KIND_IDS = Object.keys(MONSTERS) as MonsterKind[];
const KIND_INDEX = new Map<MonsterKind, number>(KIND_IDS.map((k, i) => [k, i]));
/** First key index of each animation's frames. */
const HUMAN_FRAME_BASE = {} as Record<HumanAnim, number>;
let HUMAN_FRAMES_N = 0;
for (const a of HUMAN_ANIMS) {
  HUMAN_FRAME_BASE[a] = HUMAN_FRAMES_N;
  HUMAN_FRAMES_N += HUMAN_FRAMES[a];
}
/** Which body motion plays a move (shared/action.ts MoveAnim) with this weapon in the hand. */
function swingAnim(m: MoveAnim, w: WeaponKind): HumanAnim {
  switch (m) {
    case 'overhead':
    case 'smash':
      return 'chop';
    case 'backslash':
      return 'back';
    case 'spin':
      return 'sweep';
    case 'cross':
      return w === 'dual' ? 'attack' : 'back';
    case 'thrust':
      return 'thrust';
    case 'slash':
      return w === 'sword' || w === 'greatsword' || w === 'knife' ? 'attack' : 'sweep';
    default:
      return 'attack'; // stab, draw, shoot, cast, punch: the weapon's own motion
  }
}
/** Where a running swing is in its pose, 0..1: wind-up to 0.3, the blow to 0.65, then the recovery. Bows start drawn. */
function swingPhase(act: ActAnim, now: number, w: WeaponKind): number {
  const part = (a: number, b: number): number => (b > a ? Math.max(0, Math.min(1, (now - a) / (b - a))) : 1);
  if (w === 'bow') return now < act.hitAt ? 0.5 : 0.64 + 0.36 * part(act.hitAt, act.end);
  if (w === 'crossbow') return now < act.hitAt ? 0 : 0.2 + 0.8 * part(act.hitAt, act.end);
  if (now < act.hitAt) return 0.3 * part(act.t0, act.hitAt);
  if (now < act.hitEnd) return 0.4 + 0.25 * part(act.hitAt, act.hitEnd);
  return 0.65 + 0.35 * part(act.hitEnd, act.end);
}
/** Length of a gathering stroke on the figure, ms. */
const GATHER_MS = 420;
/** Outfit → sprite-cache key index: 0 = survivor, classes, then NPC professions (8 bits hold 255). */
const OUTFIT_INDEX = new Map<string, number>([...CLASS_IDS, ...(Object.keys(NPC_ROLES) as NpcRole[]).map((r) => `npc_${r}`)].map((c, i) => [c, i + 1]));
const MINION_INDEX = new Map((Object.keys(MINIONS) as MinionKind[]).map((k, i) => [k, i]));
const MINION_ANIM_INDEX: Record<MinionAnim, number> = { idle: 0, move: 1, attack: 2 };
const MINION_ATTACK_MS = 360;
/** Animation length of NPC work swings (hammering, hoeing). */
const NPC_WORK_MS = 620;
/** Worn cloak item → HumanSpec.cloak index (survival 2026-12-18). */
const CLOAK_INDEX: Partial<Record<ItemId, number>> = { warm_cloak: 1, raincoat: 2, winter_coat: 3, diving_suit: 4, tide_mantle: 5 };
/** Fishing bobber: distance in front of the player (tiles). */
const BOBBER_DIST = 1.7;
const MONSTER_ANIM_INDEX: Record<MonsterAnim, number> = { idle: 0, move: 1, wind: 2, hurt: 3, death: 4 };
const WEAPON_INDEX = new Map(WEAPON_KINDS.map((w, i) => [w, i]));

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
  /** The appearance and what it was made from. */
  body?: Body;
  from?: BodyIn;
}

const statusHas = (st: StatusId[] | undefined, id: StatusId): boolean => !!st && st.includes(id);

/** Everything that decides how a person looks, apart from weapon, pose and water. */
interface BodyIn {
  look: Look;
  cls: ClassId | null;
  asc: string | null;
  armor: ItemId | null;
  offhand: ItemId | null;
  head: ItemId | null;
  bag: ItemId | null;
  cloak: ItemId | null;
  ward: Wardrobe | null;
  npc: NpcRole | null;
  dress: OutfitArt | null;
}
/** A finished appearance: its number in the sprite cache and the rig's input (weapon, wt, wet and tail are filled in per drawing). */
interface Body {
  id: number;
  spec: HumanSpec;
  /** Cosmetic aura (particle family), else null. */
  aura: SkillFx | null;
}
const bodies = new Map<string, Body>();
/** The same appearance always gives the same Body object, whoever wears it: a crowd of guards shares its sprites. */
function bodyOf(i: BodyIn): Body {
  const a = appearanceOf(i.look, i.cls, { armor: i.armor, offhand: i.offhand, head: i.head, bag: i.bag, cloak: i.cloak }, i.ward);
  const l = i.look;
  const dress = i.dress ?? (a.outfit === 'class' ? null : a.outfit);
  const spec: HumanSpec = {
    cls: i.cls, asc: ascStage(i.asc), body: l.body, skin: l.skin, hair: l.hair, hairColor: l.hairColor, race: l.race,
    eyes: l.eyes, face: l.face, mark: l.mark, beard: l.beard, feat: l.feat, pat: l.pat,
    tier: eqTier(a.gear.armor), shield: eqTier(a.gear.offhand), helm: eqTier(a.gear.head), bag: eqTier(a.gear.bag),
    cloak: a.gear.cloak ? (CLOAK_INDEX[a.gear.cloak] ?? 0) : 0, npc: i.npc, dress, cos: a.cos, weapon: 'none', wt: 1,
  };
  const { cos: _, ...rest } = spec;
  const key = JSON.stringify([rest, Object.values(a.cos).map((c) => (c?.slot === 'aura' ? 0 : c?.id))]);
  let b = bodies.get(key);
  if (!b) bodies.set(key, (b = { id: bodies.size + 1, spec, aura: null }));
  const aura = a.cos.aura?.fx ?? null;
  return b.aura === aura ? b : { ...b, aura };
}
/** Sprite key: weapon, tier, direction, frame and water state, then the number of the appearance (at most 53 bits). */
const spriteKey = (k: KeyPacker, id: number, spec: HumanSpec, dir: number, anim: HumanAnim, frame: number): number =>
  k
    .reset()
    .addSpan(WEAPON_INDEX.get(spec.weapon) ?? 0, WEAPON_KINDS.length)
    .addSpan(spec.wt ?? 1, 11)
    .add(dir, 3)
    .addSpan(HUMAN_FRAME_BASE[anim] + frame, HUMAN_FRAMES_N)
    .add((spec.wet ? 1 : 0) + (spec.tail ? 2 : 0), 2)
    .add(id, 24).key;

/** Stage of the latest ascension (0 = none). */
const ascStage = (id: string | null | undefined): number => (id ? (ASCENSION[id]?.stage ?? 0) : 0);

// ---------------------------------------------------------------- figures

export class Figures {
  private readonly humans = new SpriteCache();
  private readonly monsters = new SpriteCache();
  private readonly minions = new SpriteCache();
  private readonly keys = new KeyPacker();
  private readonly anims = new WeakMap<object, Anim>();
  private eyeSink: EyeSink | null = null;
  private frameId = 0;
  private figures = 0;

  /** Glow sink for the night: set before a frame's figures, null to skip. Also starts a new frame (build budget). */
  setEyes(sink: EyeSink | null): void {
    this.eyeSink = sink;
    this.frameId++;
    const st = figureStamp();
    if (st !== this.figures) {
      this.figures = st;
      this.humans.clear();
    }
    this.humans.tick(this.frameId);
    this.monsters.tick(this.frameId);
    this.minions.tick(this.frameId);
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

  /** The appearance of a figure, made again only when something it wears changed. */
  private bodyFor(a: Anim, st: PlayerView['state'], npc: PlayerView['npc']): Body {
    const f = a.from;
    const look = lookOf(st.name, st.look);
    const cls = st.cls ?? null, asc = st.asc ?? null, armor = st.armor ?? null, offhand = st.offhand ?? null, head = st.head ?? null, bag = st.bag ?? null, cloak = st.cloak ?? null, ward = st.ward ?? null;
    const role = npc?.role ?? null, dress = npc?.dress ?? null;
    if (a.body && f && f.look === look && f.cls === cls && f.asc === asc && f.armor === armor && f.offhand === offhand && f.head === head && f.bag === bag && f.cloak === cloak && f.ward === ward && f.npc === role && f.dress === dress) return a.body;
    a.from = { look, cls, asc, armor, offhand, head, bag, cloak, ward, npc: role, dress };
    return (a.body = bodyOf(a.from));
  }

  private humanSprite(id: number, spec: HumanSpec, dir: number, anim: HumanAnim, frame: number, force: boolean): PixelSprite | null {
    const key = spriteKey(this.keys, id, spec, dir, anim, frame);
    const cache = this.humans;
    const hit = cache.lookup(key);
    if (hit) return hit;
    if (!cache.allowBuild(force)) return null;
    const sp = buildHuman(spec, dir, anim, frame);
    cache.store(key, sp);
    return sp;
  }

  private monsterSprite(kind: MonsterKind, dir: number, anim: MonsterAnim, frame: number, phase: number, tier: string | undefined, force: boolean): PixelSprite | null {
    const ti = tier === 'elite' ? 1 : tier === 'champion' ? 2 : 0;
    const figure = monsterFigure(kind);
    const key = this.keys
      .reset()
      .add(KIND_INDEX.get(kind) ?? 0, 8)
      .add(ti, 2)
      .add(phase, 2)
      .add(dir, 3)
      .add(MONSTER_ANIM_INDEX[anim], 3)
      .add(frame, 3)
      .add(figure ? 1 : 0, 1).key;
    const hit = this.monsters.lookup(key);
    if (hit) return hit;
    if (!this.monsters.allowBuild(force)) return null;
    const ink = ti === 1 ? ELITE_INK : ti === 2 ? CHAMPION_INK : 0;
    const sp = figure ? buildMonsterFigure(kind, dir, anim, frame, ti ? MONSTER_TIERS[ti === 1 ? 'elite' : 'champion'].color : '') : !hasLegacyArt(kind) && beastArt(kind) ? buildBeast(kind, dir, anim, frame, phase, ink) : buildMonster(kind, dir, anim, frame, phase, ink);
    this.monsters.store(key, sp);
    return sp;
  }

  /** A player at device px foot (ax, ay), renderer scale s (device px per view unit); ctx at the identity transform. own: the player of this client (stealth stays readable). */
  drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerView, now: number, ax: number, ay: number, s: number, bob?: { ok: boolean; x: number; y: number }, own = false): void {
    const st = p.state;
    const a = this.anim(p);
    const dead = !!st.dead;
    const body = this.bodyFor(a, st, p.npc);
    const spec = body.spec;
    const look = a.from!.look;
    // Under water everyone swims; the Atlanteans of the reef have a tail there.
    const region = layerRegionAt(p.x, p.y);
    const wet = region?.layer === 'underwater';
    spec.wet = wet;
    spec.tail = wet && look.race === 'atlantean' && region!.zone === 'reef';
    const top = figureTop(look);
    const held = st.held ?? null;
    const sleeping = !dead && !!st.sleep;
    const fishing = !dead && !sleeping && !!st.fish;
    const act = p.npc?.act ?? null;
    const doing = dead || sleeping || fishing || (p.act && now >= p.act.end) ? null : p.act;
    spec.weapon = sleeping ? 'none' : fishing ? 'rod' : weaponKind(held);
    spec.wt = spec.weapon === 'none' || spec.weapon === 'rod' ? 1 : weaponTier(held);
    if (act && !dead) {
      if (act === 'hammer') spec.weapon = 'mallet';
      else if (act === 'farm') spec.weapon = 'hoe';
      else if (act === 'carry') spec.weapon = 'sack';
      else if (act === 'read') spec.weapon = 'grimoire';
      else if (act === 'sit' || act === 'eat' || act === 'talk' || act === 'tend') spec.weapon = 'none';
    }
    if (doing?.k === 'gather') {
      // The tool comes out of the bag for the stroke.
      spec.weapon = weaponKind(doing.item);
      spec.wt = spec.weapon === 'none' ? 1 : weaponTier(doing.item);
    }
    if (dead && p.npc) spec.weapon = 'none';
    if (act) spec.wt = 1;
    let face = p.a;
    if (doing?.k === 'attack') {
      face = doing.a ?? p.a;
      if (doing.move?.anim === 'spin' && now >= doing.hitAt) face += Math.min(1, (now - doing.hitAt) / Math.max(180, doing.hitEnd - doing.hitAt)) * Math.PI * 2;
    } else if (doing?.k === 'dodge') face = doing.a ?? p.a;
    const dir = dir8(face);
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
    } else if (doing?.k === 'dodge') {
      anim = 'dodge';
      frame = Math.min(HUMAN_FRAMES.dodge - 1, Math.floor(((now - doing.t0) / Math.max(1, doing.hitEnd - doing.t0)) * HUMAN_FRAMES.dodge));
    } else if (doing?.k === 'stagger') {
      anim = 'hurt';
      frame = 0;
    } else if (p.castSkill && ce >= 0 && ce < CAST_MS) {
      anim = 'cast';
      frame = Math.floor((ce / CAST_MS) * HUMAN_FRAMES.cast) % HUMAN_FRAMES.cast;
    } else if (se >= 0 && se < Math.max(160, animMs)) {
      anim = spec.weapon === 'item' ? 'reach' : 'attack';
      const n = HUMAN_FRAMES[anim];
      frame = Math.min(n - 1, Math.floor((se / Math.max(160, animMs)) * n));
    } else if (doing?.k === 'attack') {
      anim = swingAnim(doing.move?.anim ?? 'punch', spec.weapon);
      frame = Math.round(swingPhase(doing, now, spec.weapon) * (HUMAN_FRAMES[anim] - 1));
    } else if (doing?.k === 'gather') {
      anim = spec.weapon === 'none' || spec.weapon === 'item' ? 'reach' : 'attack';
      const e = Math.min(1, (now - doing.t0) / GATHER_MS);
      frame = Math.round((0.2 + 0.8 * e) * (HUMAN_FRAMES[anim] - 1));
    } else if (doing?.k === 'guard') {
      anim = 'guard';
      frame = 0;
    } else if (doing?.k === 'charge') {
      // The blow held back: the drawn bow, the raised blade, the gathered spell.
      const mv = MOVESET[moveCat(held)];
      anim = swingAnim((mv.heavy ?? mv.moves[0]).anim, spec.weapon);
      const t = now - doing.t0;
      frame = spec.weapon === 'bow' ? (t > 240 ? 2 : 0) : anim === 'attack' && mv.moves[0].anim === 'cast' ? 2 : t > 160 ? 1 : 0;
    } else if (hurt > 0.35) {
      anim = 'hurt';
      frame = 0;
    } else if (speed > 0.3) {
      anim = wet ? 'swim' : speed > (p.npc ? 2.3 : 2.9) ? 'run' : 'walk';
      const n = HUMAN_FRAMES[anim];
      frame = (((Math.floor((ph / (Math.PI * 2)) * n) % n) + n) % n);
    } else if (act === 'sit') {
      anim = p.on === 'seat' ? 'seat' : 'sit';
      frame = Math.floor(now / 1100 + a.ph) % HUMAN_FRAMES[anim];
    } else if (act === 'eat' || act === 'talk' || act === 'tend') {
      anim = act;
      frame = Math.floor(now / (act === 'tend' ? 260 : 380) + a.ph) % HUMAN_FRAMES[anim];
    } else {
      anim = wet ? 'float' : 'idle';
      frame = Math.floor((now / 420 + a.ph) % HUMAN_FRAMES.idle);
    }
    const sp = this.humanSprite(body.id, spec, dir, anim, frame, !a.last) ?? a.last;
    if (!sp) return;
    a.last = sp;
    // px: one art pixel of the effects; d: one pixel of the figure, which is drawn finer
    const px = s * VIEW_PER_PX;
    const d = px / (sp.res ?? 1);
    const sts = st.st;

    // --- under the figure
    ctx.setTransform(s, 0, 0, s, ax, ay);
    if (!dead && !p.npc && milestoneAt(st.level ?? 1).aura) levelAura(ctx, now);
    if (!dead && spec.asc && spec.cls) ascensionRing(ctx, classSkin(spec.cls), spec.asc, now);
    if (!dead && st.guard) guardRing(ctx, now);
    if (doing?.k === 'guard' && !statusHas(sts, 'stealth')) guardFront(ctx, p.a, guardOf(moveCat(held), !!st.offhand)?.arc ?? 0, now - doing.t0);
    if (!dead && sts) underStatus(ctx, sts, now, 0.3);
    const casting = !dead && p.castSkill && ce >= 0 && ce < CAST_MS ? ce / CAST_MS : -1;
    const castRgb = casting >= 0 && p.castSkill ? skinOfSkill(p.castSkill).mid : null;
    if (castRgb) castGlow(ctx, castRgb, casting, now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // --- the sprite
    const x = Math.round(ax - sp.ox * d);
    const y = Math.round(ay - sp.oy * d);
    const w = Math.round(sp.w * d);
    const h = Math.round(sp.h * d);
    ctx.imageSmoothingEnabled = d < 1.5;
    ctx.imageSmoothingQuality = 'medium';
    const base = ctx.globalAlpha;
    const hidden = !dead && statusHas(sts, 'stealth');
    const alpha0 = hidden ? base * (own ? 0.55 : 0.28) : base;
    ctx.globalAlpha = dead && !p.npc ? base * (0.85 - 0.3 * deathE) : alpha0;
    if (doing?.k === 'dodge' && !hidden) {
      // where it came from, fading
      const [bx, by] = trail(face, s);
      const img = tintOf(sp, '#dff1ff');
      for (let i = 1; i <= 3; i++) {
        ctx.globalAlpha = alpha0 * (0.42 - 0.11 * i);
        ctx.drawImage(img, x - Math.round(bx * 0.3 * i), y - Math.round(by * 0.3 * i), w, h);
      }
      ctx.globalAlpha = alpha0;
    } else if (!dead && statusHas(sts, 'evade')) {
      // afterimages
      ctx.globalAlpha = alpha0 * 0.25;
      ctx.drawImage(tintOf(sp, '#cfe8ff'), x - Math.round(4 * px), y, w, h);
      ctx.globalAlpha = alpha0 * 0.15;
      ctx.drawImage(tintOf(sp, '#cfe8ff'), x - Math.round(8 * px), y, w, h);
      ctx.globalAlpha = alpha0;
    } else if (!dead && !hidden && speed > 0.6 && statusHas(sts, 'haste')) {
      // yellow after-image behind the runner
      const [bx, by] = trail(p.a, s);
      ctx.globalAlpha = alpha0 * 0.3;
      ctx.drawImage(tintOf(sp, '#ffe680'), x - Math.round(bx * 0.16), y - Math.round(by * 0.16), w, h);
      ctx.globalAlpha = alpha0;
    }
    ctx.drawImage(sp.c, x, y, w, h);
    if (hurt > 0) {
      ctx.globalAlpha = alpha0 * 0.7 * hurt;
      ctx.drawImage(tintOf(sp, '#ff3a2a'), x, y, w, h);
    }
    if (!dead && sts) tintStatus(ctx, sp, sts, x, y, w, h, alpha0, now);
    ctx.globalAlpha = base;

    // --- glows: class aura, weapon rarity, staff orb, cast sparks (nothing gives a hidden player away to others)
    if (!dead && (own || !hidden)) {
      if (!sleeping && (spec.cls || body.aura)) classMotes(ctx, spec.cls, spec.asc ?? 0, body.aura, ax, ay, s, px, now, hashString(p.id));
      const wr = st.wr ?? 0;
      if (wr > 0 && sp.pts?.tip && sp.pts.grip) rarityGlow(ctx, x, y, d, px, sp.pts.grip, sp.pts.tip, RARITY_RGB[wr] ?? '255,255,255', wr, now);
      this.glows(ctx, sp, x, y, d, anim === 'cast' || anim === 'attack' || doing?.k === 'charge' || doing?.k === 'guard' ? 1.5 : 1);
      if (castRgb && sp.pts) castSparks(ctx, sp, x, y, d, px, castRgb, casting, now);
      if (sts) overStatus(ctx, sts, ax, ay, s, px, top, now, hashString(p.id));
      if (st.sh) shieldBubble(ctx, ax, ay, s, top, st.sh, now);
      if (wet) breathBubbles(ctx, sp, x, y, d, px, now, a.ph);
      if (sleeping) sleepBubbles(ctx, ax, ay, s, px, now, a.ph);
      if (fishing && anim === 'idle' && sp.pts?.tip) fishLine(ctx, x + sp.pts.tip[0] * d, y + sp.pts.tip[1] * d, ax, ay, s, px, p.a, now, a.ph, bob);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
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
    const art = hasLegacyArt(kind) ? null : beastArt(kind);
    const perTile = kind === 'wolf' || kind === 'corrupted_wolf' ? 3.2 : kind === 'poison_crawler' ? 4.5 : kind === 'zombie' && monsterFigure(kind) ? 5 : kind === 'deer' ? 2.6 : art ? (beastStride(kind) ?? strideOf(art.shape)) / Math.max(0.6, beastScale(kind)) : 3.0;
    const ph = this.stride(a, speed, now, perTile);
    const loop = kind === 'bat' ? 55 : art ? beastLoop(kind) : 0;
    const dir = dir8(m.a);
    const boss = isBossDef(def);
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
    } else if (loop > 0) {
      anim = 'move';
      frame = Math.floor(now / loop + a.ph) % MONSTER_FRAMES.move;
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
    // px: one art pixel of the effects; d: one pixel of the sprite (figures from 3D models are finer)
    const px = s * VIEW_PER_PX * ts;
    const d = px / (sp.res ?? 1);
    const half = MONSTER_HALF_W[kind] * ts;
    const enraged = !!st.enraged && dying < 0;
    const hidden = !!st.hide && dying < 0;
    const alpha0 = ctx.globalAlpha;

    // --- under: auras
    if (!hidden) {
      ctx.setTransform(s, 0, 0, s, ax, ay);
      if (enraged) rageAura(ctx, half, now);
      else if (boss) bossAura(ctx, kind, half * (def.zoneBoss || def.worldBoss ? 1.25 : 1), now);
      if ((def.zoneBoss || def.worldBoss) && dying < 0) phaseAura(ctx, kind, half * 0.8, now);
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
    ctx.imageSmoothingEnabled = !!sp.res;
    ctx.imageSmoothingQuality = 'low'; // the finer filter costs far more than the pictures (docs/STREAMING.md)
    if (hidden && (def.behavior === 'burrower' || def.burrow)) {
      // burrowed: a moving dirt mound, never the body (not targetable)
      dirtMound(ctx, ax, ay, s, half, now, a.ph, speed);
      ctx.imageSmoothingEnabled = true;
      return;
    }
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
    const ghost = !!def.evolution;
    if (ghost) alpha *= 0.5 + 0.12 * Math.sin(now * 0.004 + a.ph);
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, x, y, w, h);
    if (ghost) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.35;
      ctx.drawImage(tintOf(sp, art?.glow ?? '#8affd0'), x, y, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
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

    if (st.stg && dying < 0) {
      const hy = ay - (MONSTER_TOP[kind] ?? 1.1) * ts * ISO_LIFT * s - 0.05 * s;
      ctx.fillStyle = '#ffe27a';
      ctx.strokeStyle = 'rgba(60,40,0,0.8)';
      ctx.lineWidth = Math.max(1, 0.015 * s);
      for (let i = 0; i < 3; i++) {
        const w = now * 0.006 + (i * Math.PI * 2) / 3;
        const sx = ax + Math.cos(w) * 0.26 * s;
        const sy = hy + Math.sin(w) * 0.09 * s;
        const r = 0.05 * s;
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const q = (j * Math.PI) / 4;
          const rr = j % 2 ? r * 0.42 : r;
          ctx.lineTo(sx + Math.cos(q) * rr, sy + Math.sin(q) * rr);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      }
    }

    // --- over: wind-up glint, glows (eyes register for the night), statuses, champion embers
    if (wind && sp.pts?.hit) {
      ctx.setTransform(s, 0, 0, s, 0, 0);
      glint(ctx, (x + sp.pts.hit[0] * d) / s, (y + sp.pts.hit[1] * d) / s, 0.16 * Math.max(0.6, (art ? beastScale(kind) : monsterScale(kind)) * 0.6), now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    this.glows(ctx, sp, x, y, d, 1);
    if (st.tier === 'champion') embers(ctx, ax, ay, s, half, MONSTER_TOP[kind] * ts, now, hashString(m.id));
    if (def.rare) sparkles(ctx, ax, ay, s, half, MONSTER_TOP[kind] * ts, now, hashString(m.id));
    if (def.regen && st.hp < st.maxHp) regenTicks(ctx, ax, ay, s, half, MONSTER_TOP[kind] * ts, now, hashString(m.id), !!st.st?.includes('burn'));
    if (st.st) overStatus(ctx, st.st, ax, ay, s, px, MONSTER_TOP[kind] * ts, now, hashString(m.id));
    ctx.imageSmoothingEnabled = true;
  }

  /** A summoned minion at device px foot (ax, ay), scale s; ctx at the identity transform. own: summoned by this client's player. */
  drawMinion(ctx: CanvasRenderingContext2D, m: MinionView, now: number, ax: number, ay: number, s: number, own: boolean): void {
    const kind = m.state.kind;
    const spec = MINIONS[kind];
    if (!spec) return;
    const a = this.anim(m);
    const ph = this.stride(a, m.speed, now, 3.2 / Math.max(0.7, spec.art.scale));
    const since = now - m.atkAt;
    let anim: MinionAnim = 'idle';
    let frame = Math.floor(now / (spec.flying ? 130 : 320) + a.ph) % MINION_FRAMES.idle;
    if (since >= 0 && since < MINION_ATTACK_MS) {
      anim = 'attack';
      frame = Math.min(MINION_FRAMES.attack - 1, Math.floor((since / MINION_ATTACK_MS) * MINION_FRAMES.attack));
    } else if (m.speed > 0.25) {
      anim = 'move';
      frame = (spec.flying ? Math.floor(now / 80 + a.ph) : Math.floor((ph / (Math.PI * 2)) * MINION_FRAMES.move)) % MINION_FRAMES.move;
    }
    const dir = dir8(m.a);
    const key = this.keys.reset().add(MINION_INDEX.get(kind) ?? 0, 7).add(dir, 3).add(MINION_ANIM_INDEX[anim], 2).add(frame, 3).key;
    let sp = this.minions.lookup(key);
    if (!sp && this.minions.allowBuild(false)) {
      sp = buildMinion(kind, dir, anim, frame);
      this.minions.store(key, sp);
    }
    sp ??= a.last ?? undefined;
    if (!sp) return;
    a.last = sp;
    const d = s * VIEW_PER_PX;
    const half = minionHalfW(kind);
    const sts = m.state.st;

    ctx.setTransform(s, 0, 0, s, ax, ay);
    ownerRing(ctx, nameHue(m.state.owner), Math.max(0.24, half), own);
    if (sts) underStatus(ctx, sts, now, half);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const x = Math.round(ax - sp.ox * d);
    const y = Math.round(ay - sp.oy * d);
    const w = Math.round(sp.w * d);
    const h = Math.round(sp.h * d);
    ctx.imageSmoothingEnabled = false;
    const alpha0 = ctx.globalAlpha;
    // Summoned out of light: a short fade in.
    const born = Math.min(1, (now - m.bornAt) / 260);
    ctx.globalAlpha = alpha0 * born * (spec.art.shape === 'spirit' ? 0.88 : 1);
    ctx.drawImage(sp.c, x, y, w, h);
    const fe = now - m.flashAt;
    if (born < 1 || (fe >= 0 && fe < 150)) {
      ctx.globalAlpha = alpha0 * (born < 1 ? 1 - born : 0.6 * (1 - fe / 150));
      ctx.drawImage(tintOf(sp, born < 1 ? '#ffffff' : '#ff3a2a'), x, y, w, h);
    }
    if (sts) tintStatus(ctx, sp, sts, x, y, w, h, alpha0, now);
    ctx.globalAlpha = alpha0;
    this.glows(ctx, sp, x, y, d, anim === 'attack' ? 1.4 : 1);
    if (sts) overStatus(ctx, sts, ax, ay, s, d, minionTop(kind), now, hashString(m.id));
    ctx.imageSmoothingEnabled = true;
  }
}

/** Small air bubbles rising from the head under water. */
function breathBubbles(ctx: CanvasRenderingContext2D, sp: PixelSprite, x: number, y: number, d0: number, d: number, now: number, seed: number): void {
  const head = sp.pts?.head;
  if (!head) return;
  ctx.fillStyle = 'rgba(214,244,255,0.75)';
  for (let i = 0; i < 3; i++) {
    const e = (now / 1900 + seed * 0.37 + i * 0.33) % 1.6;
    if (e > 1) continue; // pauses between breaths
    const px = (head[0] * d0) / d + 4 + Math.round(Math.sin(e * 9 + i * 2) * 2) + i;
    const r = Math.max(1, Math.round((1 + (i % 2)) * d));
    ctx.globalAlpha = 0.75 * (1 - e);
    ctx.fillRect(Math.round(x + px * d), Math.round(y + head[1] * d0 + (2 - e * 20) * d), r, r);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- preview (class picker, character panel)

const previewFigures = {
  keys: new KeyPacker(),
  sprites: new SpriteCache(),
  stamp: 0,
  /** Emptied when rendered figures arrive or are switched. */
  get cache(): SpriteCache {
    const s = figureStamp();
    if (s !== this.stamp) (this.stamp = s), this.sprites.clear();
    return this.sprites;
  },
};

/**
 * Draws one character centered on `canvas` (transparent background) at a large integer pixel scale, with a soft
 * shadow. Call every animation frame with t = performance.now() (or any ms clock) to animate.
 * held: undefined = a plain weapon the class uses, null = empty hands.
 */
export function drawPreview(
  canvas: HTMLCanvasElement,
  opts: { cls: ClassId | null; asc?: string | null; look: Look; armor?: ItemId | null; held?: ItemId | null; shield?: ItemId | null; head?: ItemId | null; bag?: ItemId | null; anim?: 'idle' | 'walk' | 'attack' | 'cast'; dir?: number; t: number; /** Sprite scale; missing = as large as fits. */ k?: number; cloak?: ItemId | null; ward?: Wardrobe | null; npc?: NpcRole | null; dress?: OutfitArt | null },
): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const def = opts.cls ? CLASSES[opts.cls] : null;
  const held = opts.held === undefined ? (def ? (def.starter?.[0] ?? eqId(def.weapons[0], 1)) : null) : opts.held;
  const anim: HumanAnim = opts.anim ?? 'idle';
  const n = HUMAN_FRAMES[anim];
  const msPerFrame = anim === 'idle' ? 420 : anim === 'walk' ? 110 : anim === 'attack' ? 90 : 140;
  const frame = Math.floor(opts.t / msPerFrame) % n;
  const dir = (((opts.dir ?? 1) % 8) + 8) % 8;
  const b = bodyOf({
    look: opts.look, cls: opts.cls, asc: opts.asc ?? null, armor: opts.armor ?? null, offhand: opts.shield ?? null, head: opts.head ?? null, bag: opts.bag ?? null, cloak: opts.cloak ?? null,
    ward: opts.ward ?? null, npc: opts.npc ?? null, dress: opts.dress ?? null,
  });
  const spec = b.spec;
  spec.weapon = weaponKind(held);
  spec.wt = weaponTier(held);
  spec.wet = spec.tail = false;
  const key = spriteKey(previewFigures.keys, b.id, spec, dir, anim, frame);
  const cache = previewFigures.cache;
  let sp = cache.lookup(key);
  if (!sp) {
    sp = buildHuman(spec, dir, anim, frame);
    cache.store(key, sp);
  }
  const W = canvas.width;
  const H = canvas.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  // The idle figure of a human is about 34 × 50 px plus its weapon: fit ~44 × 66 px.
  const [fw, fh] = RACE_FIT[opts.look.race ?? 'human'] ?? RACE_FIT.human;
  // whole steps of the finer figure pixels
  const res = sp.res ?? 1;
  const k = opts.k ?? Math.max(1, Math.floor(Math.min(W / fw, H / fh) * res) / res);
  const d = k / res;
  const fx = Math.round(W / 2);
  const fy = Math.round(H - Math.max(4, H * 0.08));
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath();
  g.ellipse(fx, fy, 15 * k, 5 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.imageSmoothingEnabled = d < 1;
  g.drawImage(sp.c, Math.round(fx - sp.ox * d), Math.round(fy - sp.oy * d), sp.w * d, sp.h * d);
  if (b.aura) classMotes(g, null, 0, b.aura, fx, fy, k / VIEW_PER_PX, k, opts.t, 7);
  if (anim === 'cast' && opts.cls) {
    const rgb = classSkin(opts.cls).mid;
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
    const gx = fx + (sp.glow[i] - sp.ox) * d;
    const gy = fy + (sp.glow[i + 1] - sp.oy) * d;
    const r = sp.glow[i + 2] * d;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(${sp.glowRgb[j]},0.22)`;
    g.beginPath();
    g.arc(gx, gy, r * 1.4, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
}

export type ThumbCrop = 'head' | 'body' | 'back';
/** A small still picture of a look with a wardrobe, for the choices of ui/looks.ts. armed: with a weapon in the hand. */
export function drawThumb(canvas: HTMLCanvasElement, look: Look, ward: Wardrobe | null, cls: ClassId | null, crop: ThumbCrop, armed = false): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const b = bodyOf({ look, cls, asc: null, armor: null, offhand: null, head: null, bag: null, cloak: null, ward, npc: null, dress: null });
  const spec = b.spec;
  spec.weapon = armed ? 'sword' : 'none';
  spec.wt = armed ? 4 : 1;
  spec.wet = spec.tail = false;
  const dir = crop === 'back' ? 5 : crop === 'head' ? 2 : 1; // faces from the front: both eyes
  const key = spriteKey(previewFigures.keys, b.id, spec, dir, 'idle', 0);
  let sp = previewFigures.cache.lookup(key);
  if (!sp) previewFigures.cache.store(key, (sp = buildHuman(spec, dir, 'idle', 0)));
  const W = canvas.width;
  const H = canvas.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.imageSmoothingEnabled = false;
  if (crop === 'head') {
    const [hx, hy] = sp.pts?.head ?? [sp.ox, sp.oy - 76];
    g.drawImage(sp.c, Math.round(W / 2 - hx * 2), Math.round(H * 0.3 - hy * 2), sp.w * 2, sp.h * 2);
  } else {
    const d = Math.min(1, (H - 8) / sp.oy);
    g.imageSmoothingEnabled = d < 1;
    g.drawImage(sp.c, Math.round(W / 2 - sp.ox * d), Math.round(H - 8 - sp.oy * d), sp.w * d, sp.h * d);
    if (b.aura) classMotes(g, null, 0, b.aura, W / 2, H - 8, 2 / VIEW_PER_PX, 2, 900, 7);
  }
}

/**
 * An NPC from the hat to the knees as the map figure shows them, enlarged: the temporary portrait of the other peoples (ui/portrait.ts).
 * Races differ a lot in height, so the frame hangs on the head point of the sprite.
 */
export function drawBust(g: CanvasRenderingContext2D, W: number, H: number, n: NpcLookIn): void {
  const sp = buildHuman(bodyOf({ look: npcLook(n), cls: null, asc: null, armor: null, offhand: null, head: null, bag: null, cloak: null, ward: null, npc: n.role, dress: npcDress(n) }).spec, 1, 'idle', 0);
  const [hx, hy] = sp.pts?.head ?? [sp.ox, sp.oy - 76];
  const k = Math.max(1, Math.round((Math.min(W, H) / 56) * 2)) / 2;
  const d = k / (sp.res ?? 1);
  g.imageSmoothingEnabled = d < 1;
  g.drawImage(sp.c, Math.round(W / 2 - hx * d), Math.round(H * 0.28 - hy * d), sp.w * d, sp.h * d);
  g.imageSmoothingEnabled = true;
}

// ---------------------------------------------------------------- effects around figures

const classSkins = new Map<ClassId, Skin>();
/** Effect family of a class: its aura, else what its first own skill looks like. */
function classSkin(cls: ClassId): Skin {
  let k = classSkins.get(cls);
  if (!k) {
    const c = CLASSES[cls];
    k = c?.art.aura ? SKINS[c.art.aura] : skinOfSkill(c?.skills[0] ?? '');
    classSkins.set(cls, k);
  }
  return k;
}

/** Screen direction of world angle a, in device px per tile (after-images). */
function trail(a: number, s: number): [number, number] {
  const c = Math.cos(a);
  const n = Math.sin(a);
  return [((c - n) * ISO_W * s) / 2, ((c + n) * ISO_H * s) / 2];
}

/** A few particles of the class aura drifting around the body: 2, more with an ascension (device px). */
function classMotes(ctx: CanvasRenderingContext2D, cls: ClassId | null, asc: number, fx: SkillFx | null, ax: number, ay: number, s: number, d: number, now: number, seed: number): void {
  if (!fx && (!cls || !CLASSES[cls]?.art.aura)) return;
  const k = fx ? SKINS[fx] : classSkin(cls!);
  const ic = k.bit();
  const px = Math.max(1, Math.round(d * 0.75));
  const n = fx ? 5 : asc ? asc - 1 : 2;
  for (let i = 0; i < n; i++) {
    const e = (now * 0.00035 + i / n + (seed % 89) / 89) % 1;
    const a = i * 2.4 + seed + (k.move === 'swirl' ? e * 5 : 0);
    const h = k.move === 'fall' ? 1 - e : k.move === 'fly' || k.move === 'strike' ? 0.3 + 0.35 * ((i * 0.618) % 1) : e;
    const mx = ax + Math.cos(a) * 0.4 * s;
    const my = ay - (0.08 + h * 0.95) * ISO_LIFT * s + Math.sin(a) * 0.1 * s;
    ctx.globalAlpha = 0.7 * Math.sin(e * Math.PI);
    ctx.drawImage(ic, Math.round(mx - (ic.width * px) / 2), Math.round(my - (ic.height * px) / 2), ic.width * px, ic.height * px);
  }
  ctx.globalAlpha = 1;
}

/** Ascended classes stand on a thin turning ring in their aura colour: one arc pair per stage above 3 (view units). */
function ascensionRing(ctx: CanvasRenderingContext2D, k: Skin, stage: number, now: number): void {
  const n = stage - 3;
  ctx.save();
  ctx.scale(1, ISO_H / ISO_W);
  ctx.fillStyle = `rgba(${k.mid},${0.08 + 0.04 * n})`;
  ctx.beginPath();
  ctx.arc(0, 0, 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${k.mid},0.7)`;
  ctx.lineWidth = 0.03;
  for (let i = 0; i < n; i++) {
    const a = now * 0.0008 * (i % 2 ? -1 : 1);
    const r = 0.44 + i * 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, r, a, a + 2);
    ctx.moveTo(Math.cos(a + Math.PI) * r, Math.sin(a + Math.PI) * r);
    ctx.arc(0, 0, r, a + Math.PI, a + Math.PI + 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Friendly ring under a minion, in the owner's colour (view units). */
function ownerRing(ctx: CanvasRenderingContext2D, hue: number, r: number, own: boolean): void {
  ctx.save();
  ctx.scale(1, ISO_H / ISO_W);
  ctx.fillStyle = `hsla(${hue},75%,60%,${own ? 0.26 : 0.13})`;
  ctx.strokeStyle = `hsla(${hue},85%,${own ? 72 : 60}%,${own ? 0.95 : 0.5})`;
  ctx.lineWidth = own ? 0.045 : 0.03;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Absorb shield: a thin blue bubble around the body, denser the more is left (device px; flat shapes, no gradient). */
function shieldBubble(ctx: CanvasRenderingContext2D, ax: number, ay: number, s: number, top: number, left: number, now: number): void {
  const k = Math.min(1, left * 2.5);
  const h = (top * ISO_LIFT * s) / 2 + 0.08 * s;
  const w = 0.42 * s;
  const cy = ay - (top * ISO_LIFT * s) / 2;
  const p = 0.85 + 0.15 * Math.sin(now * 0.005);
  ctx.fillStyle = `rgba(110,190,255,${(0.08 + 0.12 * k).toFixed(3)})`;
  ctx.strokeStyle = `rgba(170,225,255,${((0.4 + 0.5 * k) * p).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, (0.02 + 0.02 * k) * s);
  ctx.beginPath();
  ctx.ellipse(ax, cy, w, h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(ax, cy, w * 0.8, h * 0.82, 0, Math.PI * 1.08, Math.PI * 1.36);
  ctx.stroke();
}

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
function castSparks(ctx: CanvasRenderingContext2D, sp: PixelSprite, x: number, y: number, d0: number, d: number, rgb: string, e: number, now: number): void {
  const pts = sp.pts!;
  ctx.globalCompositeOperation = 'lighter';
  const px = Math.max(1, Math.round(d));
  for (const h of [pts.hand, pts.lhand]) {
    if (!h) continue;
    const hx = x + h[0] * d0;
    const hy = y + h[1] * d0;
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
function rarityGlow(ctx: CanvasRenderingContext2D, x: number, y: number, d0: number, d: number, grip: [number, number], tip: [number, number], rgb: string, r: number, now: number): void {
  const gx = x + grip[0] * d0;
  const gy = y + grip[1] * d0;
  const tx = x + tip[0] * d0;
  const ty = y + tip[1] * d0;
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

/** Walk cycles per tile by shape (legs per stride). */
function strideOf(shape: string): number {
  return shape === 'spider' || shape === 'scorpion' || shape === 'crab' ? 4.5 : shape === 'boar' || shape === 'wolf' || shape === 'hound' || shape === 'lizard' ? 3.2 : shape === 'slime' ? 2.2 : 3.0;
}

function bossRgb(kind: MonsterKind): string {
  const glow = !hasLegacyArt(kind) ? beastArt(kind)?.glow : undefined;
  if (glow) return hexRgb(glow).join(',');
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

/** Burrowed monster: a dirt mound with pebbles that wobbles and kicks up dust when it moves (device px). */
function dirtMound(ctx: CanvasRenderingContext2D, ax: number, ay: number, s: number, half: number, now: number, ph: number, speed: number): void {
  const moving = speed > 0.2;
  const r = Math.max(0.32, half * 0.75) * s * ISO_W;
  const wob = Math.sin(now * (moving ? 0.03 : 0.006) + ph);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.1, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  const hgt = r * (0.42 + 0.06 * wob);
  ctx.fillStyle = '#6b4c2e';
  ctx.beginPath();
  ctx.ellipse(0, -hgt * 0.35, r, hgt, 0, Math.PI, 0);
  ctx.ellipse(0, -hgt * 0.35, r, r * 0.38, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#8a6a42';
  ctx.beginPath();
  ctx.ellipse(-r * 0.15, -hgt * 0.75, r * 0.55, hgt * 0.45, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#4a3420';
  for (let i = 0; i < 5; i++) {
    const a = ph + i * 1.9;
    ctx.fillRect(Math.round(Math.cos(a) * r * 0.7), Math.round(-hgt * 0.3 + Math.sin(a) * r * 0.2), Math.max(2, r * 0.12), Math.max(2, r * 0.1));
  }
  if (moving) {
    ctx.fillStyle = 'rgba(160,130,90,0.45)';
    for (let i = 0; i < 4; i++) {
      const e = (now * 0.002 + i / 4) % 1;
      ctx.beginPath();
      ctx.arc((i % 2 ? 1 : -1) * r * (0.8 + e * 0.5), -hgt * 0.2 - e * r * 0.6, r * 0.12 * (1 - e) + 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Rare monster: gold sparkles twinkling around the body (device px). */
function sparkles(ctx: CanvasRenderingContext2D, ax: number, ay: number, s: number, half: number, top: number, now: number, seed: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const t = (now * 0.0011 + i / 7 + (seed % 89) / 89) % 1;
    const a = i * 2.2 + seed + now * 0.0008;
    const x = ax + Math.cos(a) * half * 1.05 * s * ISO_W;
    const y = ay - (0.15 + 0.85 * ((i * 0.37 + seed * 0.01) % 1)) * top * ISO_LIFT * s + Math.sin(a) * half * 0.3 * s;
    const k = Math.sin(t * Math.PI);
    const r = (2 + 3 * k) * Math.max(1, s / 40);
    ctx.fillStyle = `rgba(255,224,102,${(0.9 * k).toFixed(3)})`;
    ctx.fillRect(Math.round(x - r), Math.round(y - 0.5), Math.round(r * 2), Math.max(1, Math.round(r * 0.35)));
    ctx.fillRect(Math.round(x - 0.5), Math.round(y - r), Math.max(1, Math.round(r * 0.35)), Math.round(r * 2));
  }
  ctx.restore();
}

/** Regenerating monster: small green "+" rising; grey with a flame when fire stops it (device px). */
function regenTicks(ctx: CanvasRenderingContext2D, ax: number, ay: number, s: number, half: number, top: number, now: number, seed: number, burning: boolean): void {
  const k = Math.max(1, s / 44);
  ctx.save();
  ctx.font = `800 ${Math.round(9 * k + 4)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const e = (now * 0.0009 + i / 3 + (seed % 53) / 53) % 1;
    const x = ax + (i - 1) * half * 0.6 * s * ISO_W;
    const y = ay - (0.4 + e * 0.7) * top * ISO_LIFT * s;
    ctx.globalAlpha = (1 - e) * (burning ? 0.55 : 0.9);
    ctx.fillStyle = burning ? '#9a9a9a' : '#6aff7a';
    ctx.fillText('+', x, y);
  }
  if (burning) {
    ctx.globalAlpha = 0.9;
    ctx.fillText('🔥', ax + half * 0.9 * s * ISO_W, ay - top * ISO_LIFT * s * 0.7);
  }
  ctx.restore();
}

/** A raised guard on the ground: the covered side as a bright arc (wards: a full ring), flashing while it is new (parry). View units around the foot. */
function guardFront(ctx: CanvasRenderingContext2D, a: number, deg: number, ageMs: number): void {
  if (!deg) return;
  const fresh = Math.max(0, 1 - ageMs / 260);
  const half = (deg * Math.PI) / 360;
  ctx.save();
  // tile directions → view: the ground is the iso square, so the arc is drawn point by point
  const n = Math.max(8, Math.round(deg / 12));
  const r = 0.62;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = a - half + (2 * half * i) / n;
    const c = Math.cos(t) * r;
    const v = Math.sin(t) * r;
    const x = ((c - v) * ISO_W) / 2;
    const y = ((c + v) * ISO_H) / 2;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(20,30,50,${(0.45 + 0.2 * fresh).toFixed(3)})`;
  ctx.lineWidth = 0.11 + 0.05 * fresh;
  ctx.stroke();
  ctx.strokeStyle = deg >= 360 ? `rgba(170,150,255,${(0.75 + 0.25 * fresh).toFixed(3)})` : `rgba(${fresh > 0 ? '255,240,180' : '190,220,255'},${(0.75 + 0.25 * fresh).toFixed(3)})`;
  ctx.lineWidth = 0.06 + 0.06 * fresh;
  ctx.stroke();
  ctx.restore();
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

/** Colour tints over the sprite: freeze ice, poison green, slow blue, burn orange, iron grey, curse violet, stun yellow. */
function tintStatus(ctx: CanvasRenderingContext2D, sp: PixelSprite, st: StatusId[], x: number, y: number, w: number, h: number, alpha: number, now: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
  let col: string | null = null;
  let a = 0;
  if (st.includes('freeze')) {
    col = '#9be4ff';
    a = 0.6;
  } else if (st.includes('poison')) {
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
  } else if (st.includes('curse')) {
    col = '#5a1e9a';
    a = 0.3 + 0.12 * pulse;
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
  if (st.includes('freeze')) {
    // ice growing from the feet
    const ic = SKINS.ice.bit();
    for (let i = 0; i < 5; i++) {
      const sc = k * (i % 2 ? 1.1 : 1.6);
      ctx.drawImage(ic, Math.round(ax + (i - 2) * halfW * 0.6 - (ic.width * sc) / 2), Math.round(ay + (i % 2 ? 2 : -1) * k - ic.height * sc * 0.85), Math.round(ic.width * sc), Math.round(ic.height * sc));
    }
  }
  if (st.includes('weaken')) {
    const ic = ICON.arrowDown();
    for (let i = 0; i < 2; i++) {
      const e = (now * 0.001 + i / 2) % 1;
      ctx.globalAlpha = Math.sin(e * Math.PI);
      ctx.drawImage(ic, Math.round(ax + (i ? 1 : -1) * halfW * 1.1 - ic.width * k), Math.round(ay - bodyH * (0.85 - 0.5 * e)), ic.width * k * 2, ic.height * k * 2);
    }
  }
  if (st.includes('curse')) {
    icon(ICON.skull(), ax - halfW * 0.7, headY - 6 * k + Math.sin(now * 0.004) * 1.5 * k, 0.9);
    const ic = SKINS.shadow.bit();
    for (let i = 0; i < 2; i++) {
      const e = (now * 0.0007 + i / 2) % 1;
      icon(ic, ax + Math.sin(i * 3 + e * 4) * halfW, ay - bodyH * (0.1 + 0.8 * e), 0.8 * (1 - e));
    }
  }
  if (st.includes('haste')) {
    // short speed lines at the heels
    ctx.fillStyle = '#ffe680';
    for (let i = 0; i < 3; i++) {
      const e = (now * 0.003 + i / 3) % 1;
      ctx.globalAlpha = 0.9 * (1 - e);
      ctx.fillRect(Math.round(ax - halfW * (0.4 + 1.1 * e)), Math.round(ay - bodyH * (0.08 + 0.16 * i)), 5 * k, k);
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

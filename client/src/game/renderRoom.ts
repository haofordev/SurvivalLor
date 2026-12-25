/**
 * The inside of buildings (interior rework, 2026-12-23): same projection, scale, figures, labels and effects as outdoors
 * (it extends Renderer), another scene. Order of a frame:
 *  1. sky behind the window panes, then the shell (art/roomShell.ts: floor and full back walls);
 *  2. on the floor: daylight under the windows, rugs, contact shadows;
 *  3. furniture, partitions, cut front walls, people, monsters and minions, sorted by footprint boxes: furniture is longer than a
 *     tile, so a single depth key per thing is not enough (a behind b when it ends before b begins on x or on y);
 *  4. the light of the hour, of windows, lamps and fires; a vignette;
 *  5. effects, labels and the placement ghost as outdoors.
 */
import { drawWindups } from './telegraph';
import { FLAT_FURNITURE, LAYERS, MINIONS, MONSTERS, Terrain, WALL_FURNITURE, darkness, furnitureSize } from '../../../shared/index';
import type { BuildingState, BuildingType, LayerId, NoteState, NpcState, RoomProp, TreasureState } from '../../../shared/index';
import { FLAT, HANGING, buildingFurnSprite, furnLight, furnSprite, furnitureFx, turn, typeFurnSprite, type FurnKind } from './art/furniture';
import { BED_KINDS } from './art/furniturePeoples2';
import { artImage, hasArt } from './art/images';
import { PROP_K, propLook, propsFrame } from './art/props';
import { tintOf, type PixelSprite } from './art/raster';
import { WALL_H, PART_H, WIN, buildShell, shellArtKey, type RoomShell, type ShellPiece } from './art/roomShell';
import { FLY_HEIGHT, VIEW_PER_PX } from './characters';
import type { MinionView, MonsterView, PlayerView } from './entities';
import { ISO_LIFT, UPRIGHT_SCALE, isoX, isoY, unIso } from './iso';
import { Renderer, monsterRadius, type Scene } from './render';
import { drawFlame, rrect } from './sprites';
import type { ClientWorld } from './world';

/** Pieces a window behind them would shine through or be hidden by. */
const TALL_KINDS = new Set<FurnKind>(['bookshelf', 'shelf', 'shop_shelf', 'wardrobe', 'fireplace', 'painting', 'trophy', 'banner', 'blackboard', 'medicine_cabinet', 'locker', 'furnace', 'machine', 'forge', 'fridge', 'cell', 'net', 'weapon_rack', 'armor_stand', 'alchemy_lab', 'carpenter_shop', 'tailor_shop', 'console', 'loom', 'stove',
  'throne', 'statue', 'column', 'organ', 'scroll_shelf', 'mirror', 'chains', 'gear_machine', 'snake_idol', 'pearl_shell', 'coral_growth', 'vat', 'star_globe', 'scales', 'crystal_cluster', 'basin']);
/** Small survival gear: its live bits are those of outdoors. */
const GEAR = new Set<BuildingType>(['water_filter', 'charcoal_filter', 'boiling_pot', 'purifier']);

const P_PIECE = 0;
const P_PROP = 1;
const P_PLAYER = 3;
const P_NPC = 4;
const P_MONSTER = 5;
const P_MINION = 6;
const P_DYING = 7;
const P_TREASURE = 8;
const P_NOTE = 9;

type Ref = ShellPiece | Furn | PlayerView | NpcState | MonsterView | MinionView | TreasureState | NoteState;
/** One sorted thing with its footprint. */
interface Part {
  k: number;
  ref: Ref;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** own player / dying progress. */
  f: number;
  mark: number;
}
/** A piece of furniture: static scenery or a player's building. */
interface Furn {
  id: string;
  kind: FurnKind;
  b: BuildingState | null;
  x: number;
  y: number;
  /** Footprint as it stands (turned) and unturned. */
  w: number;
  h: number;
  w0: number;
  h0: number;
  rot: number;
  seed: number;
  hang: boolean;
  /** Hangs on a cut partition: lower. */
  low: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
/** What lies behind the windows of a layer without a sky: colours from top to bottom, specks, the light falling in. */
const OUTSIDE: Partial<Record<LayerId, { top: string; low: string; dot: string; rise: boolean; shaft: number; rgb: string }>> = {
  underwater: { top: 'rgb(60,158,176)', low: 'rgb(14,64,98)', dot: 'rgba(205,246,255,0.8)', rise: true, shaft: 0.17, rgb: '110,225,235' },
  underground: { top: 'rgb(26,22,30)', low: 'rgb(62,48,42)', dot: 'rgb(255,190,96)', rise: false, shaft: 0.05, rgb: '255,180,100' },
  deep: { top: 'rgb(18,12,26)', low: 'rgb(58,26,50)', dot: 'rgb(226,110,190)', rise: false, shaft: 0.05, rgb: '220,110,190' },
  divine: { top: 'rgb(86,92,168)', low: 'rgb(246,214,166)', dot: 'rgb(255,250,226)', rise: false, shaft: 0.22, rgb: '255,232,178' },
};
const mixRgb = (a: number[], b: number[], t: number): string => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;

export class RoomRenderer extends Renderer {
  /** The piece being moved: drawn as the ghost only. */
  movingId: string | null = null;
  private ghostRot = 0;
  private shell: RoomShell | null = null;
  private shellKey = '';
  private furn: Furn[] = [];
  private flats: Furn[] = [];
  private furnV = -1;
  private readonly parts: Part[] = [];
  private nParts = 0;
  private readonly sorted: Part[] = [];
  /** View-unit bounds of the room. */
  private readonly vb = { x0: 0, x1: 1, y0: 0, y1: 1 };
  private vbV = -1;
  private readonly spriteOf = new WeakMap<BuildingState, PixelSprite>();

  constructor(canvas: HTMLCanvasElement, world: ClientWorld) {
    super(canvas, world, true);
  }

  /** Rooms have no streamed ground. */
  override get settled(): boolean {
    return true;
  }

  // ---------------------------------------------------------------- layout

  private layout(): void {
    const w = this.world;
    const v = w.room!;
    if (this.vbV !== w.terrainVersion) {
      this.vbV = w.terrainVersion;
      const b = this.vb;
      b.x0 = b.y0 = 1e9;
      b.x1 = b.y1 = -1e9;
      for (let y = 0; y < w.h; y++) {
        for (let x = 0; x < w.w; x++) {
          if (w.terrain[y * w.w + x] !== Terrain.RoomFloor) continue;
          b.x0 = Math.min(b.x0, isoX(x, y + 1));
          b.x1 = Math.max(b.x1, isoX(x + 1, y));
          b.y0 = Math.min(b.y0, isoY(x, y, WALL_H * PROP_K));
          b.y1 = Math.max(b.y1, isoY(x + 1, y + 1));
        }
      }
    }
    if (this.furnV !== w.furnitureVersion) {
      this.furnV = w.furnitureVersion;
      this.furn = [];
      this.flats = [];
      const wallAt = (x: number, y: number): boolean => w.inBounds(x, y) && w.terrain[y * w.w + x] === Terrain.RoomWall;
      const floorAt = (x: number, y: number): boolean => w.inBounds(x, y) && w.terrain[y * w.w + x] === Terrain.RoomFloor;
      const add = (id: string, kind: FurnKind, x: number, y: number, tw: number, th: number, rot: number, b: BuildingState | null): void => {
        const hang = HANGING.has(kind) || (!!b && WALL_FURNITURE.has(b.type));
        if (hang) rot = wallAt(x, y - 1) ? 0 : 3;
        const back = hang ? (rot === 0 ? [x, y - 1] : [x - 1, y]) : [0, 0];
        const low = hang && (floorAt(back[0] - 1, back[1] - 1) || floorAt(back[0], back[1] - 1) || floorAt(back[0] - 1, back[1]));
        const odd = rot % 2 === 1;
        const f: Furn = { id, kind, b, x, y, w: tw, h: th, w0: odd ? th : tw, h0: odd ? tw : th, rot, seed: w.hash[y * w.w + x] ?? 0, hang, low };
        (FLAT.has(kind) || (b && FLAT_FURNITURE.has(b.type)) ? this.flats : this.furn).push(f);
      };
      v.props.forEach((p: RoomProp, i) => add(`p${i}`, p.k, p.x, p.y, p.w, p.h, p.rot, null));
      for (const b of w.buildings.values()) {
        const [bw, bh] = furnitureSize(b.type, b.rot);
        add(b.id, b.type, b.x, b.y, bw, bh, b.rot ?? 0, b);
      }
    }
    const noWindow = new Set<number>();
    for (const f of this.furn) if (TALL_KINDS.has(f.kind)) for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) noWindow.add(y * w.w + x);
    const key = `${w.terrainVersion}|${v.floorStyle}|${v.wallStyle}|${v.style ?? ''}|${shellArtKey(v)}|${v.exit.x},${v.exit.y}|${(v.stairs ?? []).map((s) => `${s.x},${s.y},${s.to}`).join(';')}|${[...noWindow].sort((a, b) => a - b).join(',')}`;
    if (key !== this.shellKey) {
      this.shellKey = key;
      this.shell = buildShell({ w: w.w, h: w.h, terrain: w.terrain, view: v, noWindow });
    }
  }

  override terrainChanged(): void {
    /* the shell follows world.terrainVersion */
  }

  /** Extra room at the bottom of the screen (iso units): the build bar on a phone. */
  dock = 0;

  /** Small rooms are centred (and a little closer), big ones clamp the camera at their walls. */
  override setCamera(x: number, y: number, tilesAcross: number): void {
    this.layout();
    const W = this.canvas.width;
    const H = this.canvas.height;
    const b = this.vb;
    const m = Math.min(W, H);
    const need = Math.max(((b.x1 - b.x0 + 1.2) * m) / W, ((b.y1 - b.y0 + 2.2) * m) / H);
    const across = Math.min(tilesAcross, Math.max(tilesAcross * 0.74, need));
    const hw = (W / m) * across * 0.5;
    const hh = (H / m) * across * 0.5;
    const fit = (c: number, lo: number, hi: number, half: number, pad0: number, pad1: number): number =>
      hi - lo + pad0 + pad1 <= 2 * half ? (lo - pad0 + hi + pad1) / 2 : Math.max(lo - pad0 + half, Math.min(hi + pad1 - half, c));
    // the bottom of the screen carries the toolbar
    const [wx, wy] = unIso(fit(isoX(x, y), b.x0, b.x1, hw, 0.6, 0.6), fit(isoY(x, y), b.y0, b.y1, hh, 0.6, 1.6 + this.dock));
    super.setCamera(wx, wy, across);
  }

  override setGhost(type: BuildingType | null, tx = 0, ty = 0, ok = true, rot = 0): void {
    this.ghostRot = rot;
    super.setGhost(type, tx, ty, ok);
  }

  // ---------------------------------------------------------------- sorting

  private part(k: number, ref: Ref, x0: number, y0: number, x1: number, y1: number, f = 0): void {
    let p = this.parts[this.nParts];
    if (!p) this.parts.push((p = { k, ref, x0, y0, x1, y1, f, mark: 0 }));
    p.k = k;
    p.ref = ref;
    p.x0 = x0;
    p.y0 = y0;
    p.x1 = x1;
    p.y1 = y1;
    p.f = f;
    p.mark = 0;
    this.nParts++;
  }
  private mover(k: number, ref: Ref, x: number, y: number, f = 0, r = 0.18): void {
    this.part(k, ref, x - r, y - r, x + r, y + r, f);
  }

  /** a must be drawn before b. */
  private static behind(a: Part, b: Part): boolean {
    // no overlap on screen: the order does not matter
    if (a.x1 - a.y0 <= b.x0 - b.y1 || b.x1 - b.y0 <= a.x0 - a.y1) return false;
    const E = 0.02;
    const ab = a.x1 <= b.x0 + E || a.y1 <= b.y0 + E;
    const ba = b.x1 <= a.x0 + E || b.y1 <= a.y0 + E;
    if (ab !== ba) return ab;
    return a.x0 + a.x1 + a.y0 + a.y1 < b.x0 + b.x1 + b.y0 + b.y1;
  }

  private sort(): Part[] {
    const n = this.nParts;
    const list = this.parts.slice(0, n).sort((a, b) => a.x0 + a.y0 + a.x1 + a.y1 - (b.x0 + b.y0 + b.x1 + b.y1));
    const out = this.sorted;
    out.length = 0;
    const visit = (p: Part): void => {
      p.mark = 1;
      for (const q of list) if (!q.mark && RoomRenderer.behind(q, p)) visit(q);
      out.push(p);
    };
    for (const p of list) if (!p.mark) visit(p);
    return out;
  }

  // ---------------------------------------------------------------- frame

  override draw(sc: Scene, now: number): void {
    if (!this.world.room) return;
    this.layout();
    const ctx = this.ctx;
    const shell = this.shell!;
    const view = this.world.room;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0a080c';
    ctx.fillRect(0, 0, W, H);
    this.nBoxes = 0;
    this.nEyes = 0;
    this.nLights = 0;
    const under = view.floor === 2;
    // layers without a sky keep their own hour
    const layer = view.layer && !LAYERS[view.layer].sky ? view.layer : null;
    const night = layer ? 1 - LAYERS[layer].light : darkness(sc.time.t, sc.dayFraction);

    // 1. sky and shell
    this.sky(sc, shell, night, layer, now);
    this.blitPixel(shell.base, this.ox, this.oy, 1);

    // 2. the floor
    this.ground();
    if (!under) this.shafts(shell, night, layer, now);
    for (const f of this.flats) if (f.b?.id !== this.movingId || !f.b) this.drawFurn(f, now);
    this.ground();
    for (const f of this.furn) {
      if (f.hang || (f.b && f.b.id === this.movingId)) continue;
      ctx.fillStyle = 'rgba(12,6,16,0.2)';
      rrect(ctx, f.x + 0.02, f.y + 0.04, f.w + 0.06, f.h + 0.06, 0.18);
      ctx.fill();
    }
    this.exitHint(sc, now);

    // 3. everything upright
    this.nParts = 0;
    for (const p of shell.pieces) this.part(P_PIECE, p, p.x0, p.y0, p.x1, p.y1);
    for (const f of this.furn) {
      if (f.b && f.b.id === this.movingId) continue;
      if (f.hang) this.part(P_PROP, f, f.x, f.y, f.rot === 0 ? f.x + f.w : f.x + 0.06, f.rot === 0 ? f.y + 0.06 : f.y + f.h);
      else this.part(P_PROP, f, f.x, f.y, f.x + f.w, f.y + f.h);
    }
    const self = sc.self;
    this.selfKey = self.x + self.y;
    const sx = this.dx(self.x, self.y);
    const sy = this.dy(self.x, self.y);
    const sb = this.selfBox;
    sb.x0 = sx - 0.2 * this.s;
    sb.x1 = sx + 0.2 * this.s;
    sb.y0 = sy - 0.9 * this.s;
    sb.y1 = sy - 0.15 * this.s;
    this.bodies.clear();
    if (!this.toBed(self)) this.mover(P_PLAYER, self, self.x, self.y, 1);
    for (const p of sc.players.values()) if (!this.toBed(p)) this.mover(P_PLAYER, p, p.x, p.y);
    if (sc.atlas) {
      for (const n of sc.atlas.npcs.values()) {
        const nv = sc.live.view(n);
        if (!nv.on || !this.seatOn(nv, n)) this.mover(P_NPC, n, nv.x, nv.y);
      }
      for (const n of sc.atlas.notes.values()) this.part(P_NOTE, n, n.x + 0.3, n.y + 0.3, n.x + 0.7, n.y + 0.7);
    }
    for (const m of sc.monsters.values()) this.mover(P_MONSTER, m, m.x, m.y);
    for (const m of sc.minions.values()) this.mover(P_MINION, m, m.x, m.y);
    for (const d of sc.dying) {
      const e = (now - d.at) / 300;
      if (e < 1) this.mover(P_DYING, d.m, d.m.x, d.m.y, Math.max(0, e));
    }
    for (const t of sc.treasures.visible.values()) this.part(P_TREASURE, t, t.x + 0.1, t.y + 0.2, t.x + 0.9, t.y + 0.8);

    this.ground();
    for (let i = 0; i < this.nParts; i++) {
      const p = this.parts[i];
      if (p.k < P_PLAYER || p.k === P_NOTE || p.k === P_DYING) continue;
      const x = (p.x0 + p.x1) / 2;
      const y = (p.y0 + p.y1) / 2;
      if (p.k === P_MONSTER) {
        const mk = (p.ref as MonsterView).state.kind;
        if ((p.ref as MonsterView).state.hide && MONSTERS[mk]?.burrow) continue;
        this.shadow(x, y, Math.max(0.25, monsterRadius(mk)) * (FLY_HEIGHT[mk] ? 0.7 : 1), 0.22);
      } else this.shadow(x, y, 0.3, 0.2);
    }
    this.figures.setEyes(this);
    propsFrame();
    for (const p of this.sort()) {
      switch (p.k) {
        case P_PIECE:
          this.drawPiece(p.ref as ShellPiece, self);
          break;
        case P_PROP:
          this.drawFurn(p.ref as Furn, now, p, self);
          this.drawBodies(sc, p.ref as Furn, now);
          break;
        case P_PLAYER:
          this.drawFigure(p.ref as PlayerView, p.f === 1, now);
          break;
        case P_NPC:
          this.drawNpc(sc, p.ref as NpcState, now);
          break;
        case P_MONSTER:
          this.drawMonsterFig(p.ref as MonsterView, -1, now);
          break;
        case P_DYING:
          this.drawMonsterFig(p.ref as MonsterView, p.f, now);
          break;
        case P_MINION: {
          const m = p.ref as MinionView;
          if (!MINIONS[m.state.kind]) break;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          this.figures.drawMinion(ctx, m, now, this.dx(m.x, m.y), this.dy(m.x, m.y), this.s, m.state.owner === self.id);
          break;
        }
        case P_TREASURE:
          this.drawTreasureItem(sc, p.ref as TreasureState, now);
          break;
        case P_NOTE:
          this.drawNoteItem(sc, p.ref as NoteState, now);
          break;
      }
    }
    ctx.globalAlpha = 1;

    // 4. light
    const lit = Math.max(0, Math.min(1, view.light));
    const dark = under ? 0.62 - 0.2 * lit : lerp(0.16, 0.8 - 0.3 * lit, night);
    this.roomLights(sc, shell, night, now);
    this.spellLights(sc, now);
    this.lights.length = this.nLights;
    ctx.save();
    ctx.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    ctx.clip(shell.outline);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.lighting.render(ctx, dark, this.lights, this.dpr, false, false, 0.62);
    ctx.restore();
    this.vignette(W, H);

    // 5. overlays
    this.ground();
    this.drawBowRange(sc);
    this.drawInteraction(sc, now);
    drawWindups(ctx, sc.monsters.values(), now);
    sc.fx.drawWorld(ctx, now);
    if (this.ghost) this.drawGhost(this.ghost);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (dark > 0.25) this.drawEyeGlow(dark);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    sc.treasures.drawGlints(ctx, this, now, dark);
    sc.fx.draw(ctx, this.projectFn, now);
    this.drawLabels(sc, now);
    this.drawStructMarks(sc, now);
  }

  // ---------------------------------------------------------------- people on furniture

  /** Who lies or sits on a piece this frame: drawn right after it. */
  private readonly bodies = new Map<Furn, { v: PlayerView; npc: NpcState | null }[]>();

  private onto(f: Furn, v: PlayerView, npc: NpcState | null): true {
    const l = this.bodies.get(f);
    if (l) l.push({ v, npc });
    else this.bodies.set(f, [{ v, npc }]);
    return true;
  }
  /** The bed or chair under an NPC. */
  private seatOn(v: PlayerView, n: NpcState): boolean {
    for (const f of this.furn) {
      if (!BED_KINDS.has(f.kind) && f.kind !== 'chair' && f.kind !== 'bench') continue;
      if (v.x >= f.x && v.x <= f.x + f.w && v.y >= f.y && v.y <= f.y + f.h) return this.onto(f, v, n);
    }
    return false;
  }
  /** A sleeping player lies in the nearest free bed (the server only knows them next to it). */
  private toBed(v: PlayerView): boolean {
    if (!v.state.sleep || v.state.dead) return false;
    let best: Furn | null = null;
    let bd = 3;
    for (const f of this.furn) {
      if (!BED_KINDS.has(f.kind) || this.bodies.has(f)) continue;
      const d = Math.hypot(f.x + f.w / 2 - v.x, f.y + f.h / 2 - v.y);
      if (d < bd) [bd, best] = [d, f];
    }
    return !!best && this.onto(best, v, null);
  }
  private drawBodies(sc: Scene, f: Furn, now: number): void {
    const list = this.bodies.get(f);
    if (!list) return;
    for (const { v, npc } of list) {
      if (BED_KINDS.has(f.kind) && v.state.sleep) {
        // whoever lives here sleeps with the lid closed
        if (f.kind !== 'coffin' || !npc) this.drawSleeper(v, v === sc.self, now, f.x + f.w / 2, f.y + f.h / 2, [1, 2, 3, 0][f.rot & 3], { w: f.w0, h: f.h0, seed: f.seed, arch: this.world.room?.style, kind: hasArt('furniture/bed') ? 'art' : 'bed' });
        if (npc) {
          const [x, y] = [this.dx(v.x, v.y), this.dy(v.x, v.y)];
          this.pushBox('npc', npc.id, x - 0.6 * this.s, y - 0.7 * this.s, x + 0.6 * this.s, y + 0.3 * this.s);
        }
      } else if (npc) this.drawNpc(sc, npc, now);
    }
    // the back of a chair turned away from the camera
    if (f.kind === 'chair' && (f.rot === 1 || f.rot === 2) && !hasArt('furniture/chair')) {
      this.blitPixel(furnSprite('chair_back', { w: 1, h: 1, rot: f.rot, stage: 0, lit: true, seed: 0 }), this.dx(f.x + 0.5, f.y + 0.5), this.dy(f.x + 0.5, f.y + 0.5), 1);
    }
  }

  // ---------------------------------------------------------------- shell

  /** Device px of a point `a` along a window's wall, `u` up it (model units). */
  private winPt(w: { side: 'N' | 'W'; x: number; y: number }, a: number, u: number): [number, number] {
    const x = w.side === 'N' ? w.x + a : w.x;
    const y = w.side === 'N' ? w.y : w.y + a;
    return [this.dx(x, y), this.dy(x, y, u * PROP_K)];
  }

  private sky(sc: Scene, shell: RoomShell, night: number, layer: LayerId | null, now: number): void {
    const ctx = this.ctx;
    const out = layer ? OUTSIDE[layer] : undefined;
    const wet = sc.time.weather === 'rain' || sc.time.weather === 'heavy_rain' || sc.time.weather === 'storm' || sc.time.weather === 'fog';
    const day = wet ? [150, 166, 178] : [158, 208, 236];
    const low = wet ? [176, 184, 186] : [214, 232, 214];
    const nTop = sc.time.bloodMoon ? [70, 14, 22] : [18, 24, 56];
    const nLow = sc.time.bloodMoon ? [120, 34, 34] : [44, 56, 96];
    for (const w of shell.windows) {
      const [ax, ay] = this.winPt(w, WIN.a0 - 0.03, WIN.u1 + 0.03);
      const [bx, by] = this.winPt(w, WIN.a1 + 0.03, WIN.u1 + 0.03);
      const [cx, cy] = this.winPt(w, WIN.a1 + 0.03, WIN.u0 - 0.03);
      const [ex, ey] = this.winPt(w, WIN.a0 - 0.03, WIN.u0 - 0.03);
      const g = ctx.createLinearGradient(0, Math.min(ay, by), 0, Math.max(cy, ey));
      g.addColorStop(0, out ? out.top : mixRgb(day, nTop, night));
      g.addColorStop(1, out ? out.low : mixRgb(low, nLow, night));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.closePath();
      ctx.fill();
      if (out) {
        // bubbles rising, stars, or far lights of the cavern
        ctx.fillStyle = out.dot;
        for (let i = 0; i < 7; i++) {
          const q = WIN.a0 + ((i * 0.377 + w.x * 0.23 + w.y * 0.61) % 1) * (WIN.a1 - WIN.a0);
          const k = (i * 0.291 + w.y * 0.17 + w.x * 0.37 + (out.rise ? now * 0.00009 * (1 + (i % 3) * 0.4) : 0)) % 1;
          const [px, py] = this.winPt(w, q, WIN.u0 + k * (WIN.u1 - WIN.u0));
          ctx.globalAlpha = out.rise ? 0.6 : 0.45 + 0.4 * Math.sin(now * 0.0011 + i * 2.1);
          ctx.beginPath();
          ctx.arc(px, py, (out.rise ? 0.03 : 0.02) * (1 + (i % 3) * 0.4) * this.s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // a slanted reflection
      const [r0x, r0y] = this.winPt(w, 0.24, WIN.u1);
      const [r1x, r1y] = this.winPt(w, 0.42, WIN.u1);
      const [r2x, r2y] = this.winPt(w, 0.3, WIN.u0);
      const [r3x, r3y] = this.winPt(w, 0.12, WIN.u0);
      ctx.fillStyle = `rgba(255,255,255,${lerp(0.22, 0.07, night).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(r0x, r0y);
      ctx.lineTo(r1x, r1y);
      ctx.lineTo(r2x, r2y);
      ctx.lineTo(r3x, r3y);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Daylight (or a breath of moonlight) falling through the windows onto the floor. Ground matrix. */
  private shafts(shell: RoomShell, night: number, layer: LayerId | null, now: number): void {
    const ctx = this.ctx;
    const world = this.world;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const out = layer ? OUTSIDE[layer] : undefined;
    // under water the light wavers
    const a = out ? out.shaft * (out.rise ? 1 + 0.25 * Math.sin(now * 0.0013) : 1) : lerp(0.2, 0.05, night);
    const rgb = out ? out.rgb : night > 0.6 ? '120,150,255' : '255,232,176';
    for (const w of shell.windows) {
      const n = w.side === 'N';
      const g = n ? ctx.createLinearGradient(0, w.y + 0.2, 0, w.y + 2.3) : ctx.createLinearGradient(w.x + 0.2, 0, w.x + 2.3, 0);
      g.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      for (const [q0, q1] of [[0.16, 0.48], [0.53, 0.84]]) {
        ctx.beginPath();
        const p = (q: number, d: number): [number, number] => (n ? [w.x + q + d * 0.35, w.y + d] : [w.x + d, w.y + q + d * 0.35]);
        ctx.moveTo(...p(q0, 0.3));
        ctx.lineTo(...p(q1, 0.3));
        ctx.lineTo(...p(q1, 2.2));
        ctx.lineTo(...p(q0, 2.2));
        ctx.closePath();
        // never on the void
        const ex = n ? w.x + 1 : w.x + 2;
        const ey = n ? w.y + 2 : w.y + 1;
        if (world.inBounds(ex, ey)) ctx.fill();
      }
    }
    ctx.restore();
  }

  /** The way out: a soft light on the mat and an arrow pointing out of the door. Ground matrix. */
  private exitHint(sc: Scene, now: number): void {
    const v = this.world.room!;
    if (v.kind === 'house' && (v.floor ?? 0) !== 0) return;
    const ctx = this.ctx;
    const near = Math.hypot(v.exit.x + 0.5 - sc.self.x, v.exit.y + 0.5 - sc.self.y) < 2.5;
    const p = (now * 0.0012) % 1;
    const y = v.exit.y + 0.42 + p * 0.28;
    ctx.strokeStyle = `rgba(255,236,178,${((near ? 0.95 : 0.5) * Math.sin(p * Math.PI)).toFixed(3)})`;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(v.exit.x + 0.32, y);
    ctx.lineTo(v.exit.x + 0.5, y + 0.16);
    ctx.lineTo(v.exit.x + 0.68, y);
    ctx.stroke();
  }

  private drawPiece(p: ShellPiece, self: PlayerView): void {
    let alpha = 1;
    if (p.tall && (p.x0 >= self.x || p.y0 >= self.y)) {
      const d = this.s * VIEW_PER_PX;
      const x = this.ox - p.sp.ox * d;
      const y = this.oy - p.sp.oy * d;
      alpha = this.seeThrough(this.selfKey + 1, x, y, x + p.sp.w * d, y + p.sp.h * d);
    }
    this.blitPixel(p.sp, this.ox, this.oy, alpha);
  }

  // ---------------------------------------------------------------- furniture

  private sprite(f: Furn): PixelSprite {
    if (!f.b) return furnSprite(f.kind, { w: f.w0, h: f.h0, rot: f.rot, stage: 0, lit: true, seed: f.seed, arch: this.world.room?.style });
    const b = f.b.rot === f.rot || !f.hang ? f.b : { ...f.b, rot: f.rot };
    const sp = buildingFurnSprite(b, f.seed, this.spriteOf.get(f.b) ?? null);
    this.spriteOf.set(f.b, sp);
    return sp;
  }

  private drawFurn(f: Furn, now: number, p?: Part, self?: PlayerView): void {
    const ctx = this.ctx;
    const s = this.s;
    const ax = this.dx(f.x + f.w / 2, f.y + f.h / 2);
    let ay = this.dy(f.x + f.w / 2, f.y + f.h / 2);
    if (f.low) ay += (WALL_H - PART_H) * 0.55 * PROP_K * ISO_LIFT * s;
    const key = `furniture/${f.kind}`;
    let alpha = 1;
    if (hasArt(key)) {
      const img = artImage(key);
      if (!img) return;
      // art files: as wide as the footprint diamond, bottom centre = its front corner; turned pieces are mirrored
      const w = ((f.w + f.h) / 2) * s;
      const h = (w * img.naturalHeight) / img.naturalWidth;
      const by = this.dy(f.x + f.w, f.y + f.h);
      ctx.setTransform(f.rot % 2 ? -1 : 1, 0, 0, 1, ax, by);
      ctx.drawImage(img, -w / 2, -h, w, h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (f.b) this.pushBox('building', f.b.id, ax - w / 2, by - h, ax + w / 2, by);
      return;
    }
    const sp = this.sprite(f);
    const d = s * VIEW_PER_PX;
    if (p && self && !f.hang && sp.oy * d > 0.7 * s && (p.x0 >= self.x - 0.1 || p.y0 >= self.y - 0.1)) {
      const x = ax - sp.ox * d;
      const y = ay - sp.oy * d;
      alpha = this.seeThrough(this.selfKey + 1, x, y, x + sp.w * d, y + sp.h * d);
    }
    this.blitPixel(sp, ax, ay, alpha);
    if (f.b) this.pushBox('building', f.b.id, this.hb.x0, this.hb.y0, this.hb.x1, this.hb.y1);
    if (f.b && GEAR.has(f.b.type)) {
      this.propFx(f.b, propLook(f.b), ax, ay, alpha, now);
      return;
    }
    const k = Math.max(1, Math.round(d));
    const seed = f.x * 12.9898 + f.y * 78.233;
    const u = UPRIGHT_SCALE * s;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    for (const e of furnitureFx(f.kind, f.w0, f.h0, this.world.room?.style)) {
      const [tx, ty] = turn(f.rot, e.x, e.y);
      this.propPt(ax, ay, tx, ty, e.u);
      const { x, y } = this.pt;
      if (e.k === 'fire' || e.k === 'flame') {
        ctx.setTransform(u, 0, 0, u, x, y);
        drawFlame(ctx, 0, 0, e.size, now, seed + e.x, e.rgb);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else if (e.k === 'steam') this.steam(x, y, now, seed, k);
      else if (e.k === 'sparks') this.sparks(x, y, now, seed, k, 4);
      else this.motes(x, y + e.u * PROP_K * ISO_LIFT * s, e.size, e.u, 0.7, now, seed, k, e.rgb);
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  protected override buildingTop(b: BuildingState): number {
    const sp = this.spriteOf.get(b);
    return sp ? (sp.oy * VIEW_PER_PX) / ISO_LIFT : 0.8;
  }

  protected override drawGhost(g: { type: BuildingType; x: number; y: number; ok: boolean }): void {
    const ctx = this.ctx;
    const w = this.world;
    const hang = WALL_FURNITURE.has(g.type);
    const rot = hang ? (w.inBounds(g.x, g.y - 1) && w.terrain[(g.y - 1) * w.w + g.x] === Terrain.RoomWall ? 0 : 3) : this.ghostRot;
    const [fw, fh] = furnitureSize(g.type, rot);
    this.ground();
    for (let y = g.y; y < g.y + fh; y++) {
      for (let x = g.x; x < g.x + fw; x++) {
        ctx.fillStyle = g.ok ? 'rgba(90,235,120,0.3)' : 'rgba(255,70,60,0.32)';
        ctx.fillRect(x + 0.03, y + 0.03, 0.94, 0.94);
      }
    }
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = g.ok ? 'rgba(140,255,160,0.95)' : 'rgba(255,120,110,0.95)';
    ctx.strokeRect(g.x, g.y, fw, fh);
    if (!hang && !FLAT_FURNITURE.has(g.type)) {
      // which way its front looks
      const [ox, oy] = turn(rot, 0, 1);
      const cx = g.x + fw / 2 + ox * (fw / 2 + 0.22);
      const cy = g.y + fh / 2 + oy * (fh / 2 + 0.22);
      ctx.beginPath();
      ctx.moveTo(cx + ox * 0.18, cy + oy * 0.18);
      ctx.lineTo(cx - oy * 0.2, cy + ox * 0.2);
      ctx.lineTo(cx + oy * 0.2, cy - ox * 0.2);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
    }
    const ax = this.dx(g.x + fw / 2, g.y + fh / 2);
    const ay = this.dy(g.x + fw / 2, g.y + fh / 2);
    const mv = this.movingId ? w.buildings.get(this.movingId) : null;
    const sp = typeFurnSprite(g.type, rot, mv?.lvl ?? 1);
    this.blitPixel(sp, ax, ay, 0.72);
    const hb = this.hb;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.3;
    ctx.drawImage(tintOf(sp, g.ok ? '#5aff7a' : '#ff3a2a'), hb.x0, hb.y0, hb.x1 - hb.x0, hb.y1 - hb.y0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    this.ground();
  }

  protected override drawInteraction(sc: Scene, now: number): void {
    const h = sc.hover;
    if (!h || h.kind !== 'building') return super.drawInteraction(sc, now);
    const [fw, fh] = furnitureSize(h.b.type, h.b.rot);
    const ctx = this.ctx;
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = h.inRange ? `rgba(255,225,130,${(0.6 + 0.4 * Math.sin(now * 0.008)).toFixed(3)})` : 'rgba(255,255,255,0.45)';
    rrect(ctx, h.b.x - 0.02, h.b.y - 0.02, fw + 0.04, fh + 0.04, 0.12);
    ctx.stroke();
  }

  // ---------------------------------------------------------------- light

  private roomLights(sc: Scene, shell: RoomShell, night: number, now: number): void {
    const v = this.world.room!;
    for (const w of shell.windows) {
      const n = w.side === 'N';
      this.light(n ? w.x + 0.6 : w.x + 0.9, n ? w.y + 0.9 : w.y + 0.6, lerp(3.4, 1.6, night), false);
    }
    for (const list of [this.furn, this.flats]) {
      for (const f of list) {
        const l = furnLight(f.kind, this.world.room?.style);
        if (!l) continue;
        const flick = l.rgb ? 1 : 1 + 0.03 * Math.sin(now * 0.009 + f.x * 3) + 0.02 * Math.sin(now * 0.023 + f.y);
        this.light(f.x + f.w / 2, f.y + f.h / 2, l.r * flick, !l.rgb, l.rgb ?? undefined);
      }
    }
    if (v.kind === 'site' || (v.floor ?? 0) === 0) this.light(v.exit.x + 0.5, v.exit.y + 0.8, 2, true);
    for (const st of v.stairs ?? []) this.light(st.x + 0.5, st.y + 0.7, 1.6, false);
    this.light(sc.self.x, sc.self.y, 2.6, false);
    for (const p of sc.players.values()) this.light(p.x, p.y, 1.8, false);
  }

  private vignette(W: number, H: number): void {
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    g.addColorStop(0, 'rgba(8,5,10,0)');
    g.addColorStop(1, 'rgba(8,5,10,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

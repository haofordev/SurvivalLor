/**
 * Furniture and crafting buildings inside rooms (interior rework, 2026-12-23), on the same Raster pipeline as people
 * (art/raster.ts), so everything shares one pixel grid, one light (upper left) and one outline style.
 *
 * Every piece is modelled once in LOCAL coordinates: x along its width, y toward its front (rot 0 = front faces +y, the
 * lower-left of the screen), u up, all in tiles around the middle of its footprint. The Pen turns the model for rot 1..3, so
 * each piece has four real facings. PropKinds of site rooms (interiors.ts RoomProp) and BuildingTypes of player houses share
 * the same models. Live bits (fire, steam, motes) are listed by furnitureFx and drawn by renderRoom.ts.
 */
import type { ArchStyle, BuildingState, BuildingType } from '../../../../shared/index';
import { STATIONS, furnitureSize, isCraftStation } from '../../../../shared/index';
import { archFire, archSwap } from './archStyles';
import { bedHead, type FurnLook, type FurnKind, type V3, type LFx, Pen, C, BOOKS, JARS, TRIM, hn, planks, oakX, oakU, walU, walX, pineX, bricks, stones, slates, legs, bottle, candle, book, lantern, workTop, toolBoard, anvilAt, type Draw, crystal, runeRing } from './furnKit';
import { PEOPLE_FLAT, PEOPLE_FX, PEOPLE_HANGING, PEOPLE_LIGHTS, PEOPLE_MODELS } from './furniturePeoples';
import { PROP_K, isPixelProp, propLook, structureIdle, structureSprite } from './props';
import { RASTER, type Mat, type PixelSprite } from './raster';

// ---------------------------------------------------------------- models: home

const bed: Draw = (p, L) => {
  const { w, h } = L;
  const x0 = -w / 2 + 0.07;
  const x1 = w / 2 - 0.07;
  const y0 = -h / 2 + 0.06;
  const y1 = h / 2 - 0.08;
  const [bl, bd] = L.arch && L.arch !== 'human' ? [C.red, C.redD] : [[C.red, C.redD], [C.blue, C.blueD], [C.green, C.greenD], [C.purple, C.purpleD]][Math.floor(L.seed * 4) % 4];
  p.box(x0, x1, y0, y1, 0.08, 0.26, C.oak, planks(C.oakD, C.oakL, 'y'));
  for (const x of [x0, x1]) p.box(x - 0.045, x + 0.045, y1 - 0.05, y1 + 0.04, 0, 0.42, C.oakD);
  p.box(x0 + 0.03, x1 - 0.03, y0 + 0.02, y1 - 0.03, 0.26, 0.4, C.linen);
  const f = y0 + 0.62;
  p.box(x0 - 0.01, x1 + 0.01, f, y1 - 0.02, 0.2, 0.44, bl, (s) => {
    if (s.nu > 0.5 && s.y < f + 0.13) return C.cream;
    const k = (s.y + 10) / 0.24;
    return k - Math.floor(k) < 0.14 || (s.nu < 0.5 && s.u < 0.235) ? bd : undefined;
  });
  p.cap(-w * 0.22, y0 + 0.24, 0.46, w * 0.22, y0 + 0.24, 0.46, 0.1, C.cream);
  bedHead(p, w, x0, x1, y0);
};

/** What lies over the sleeper of a bed: the quilt with a body under it, and the headboard when it is on the near side. */
const bed_cover: Draw = (p, L) => {
  const { w, h } = L;
  const x0 = -w / 2 + 0.07;
  const x1 = w / 2 - 0.07;
  const y0 = -h / 2 + 0.06;
  const y1 = h / 2 - 0.08;
  const [bl, bd] = L.arch && L.arch !== 'human' ? [C.red, C.redD] : [[C.red, C.redD], [C.blue, C.blueD], [C.green, C.greenD], [C.purple, C.purpleD]][Math.floor(L.seed * 4) % 4];
  const f = y0 + 0.66;
  const quilt: LFx = (s) => {
    if (s.u < 0.2) return null;
    if (s.y < f + 0.12) return C.cream;
    const k = (s.y + 10) / 0.24;
    return k - Math.floor(k) < 0.14 ? bd : undefined;
  };
  p.box(x0 - 0.015, x1 + 0.015, f, y1 - 0.01, 0.2, 0.46, bl, quilt);
  p.cap(0, f + 0.2, 0.42, 0, y1 - 0.34, 0.4, 0.23, bl, 0.17, quilt); // body and legs
  p.cap(-0.08, y1 - 0.2, 0.45, 0.08, y1 - 0.2, 0.45, 0.12, bl, 0.12, quilt); // feet
  if (p.rot === 1 || p.rot === 2) bedHead(p, w, x0, x1, y0);
};
/** A mat with a pillow and a blanket for who has no bed; and what lies over the sleeper on it. */
const bedroll: Draw = (p) => {
  p.box(-0.32, 0.32, -0.8, 0.8, 0, 0.05, C.linenD, (s) => (Math.abs(s.x) > 0.27 || Math.abs(s.y) > 0.75 ? C.leather : undefined));
  p.cap(-0.13, -0.6, 0.1, 0.13, -0.6, 0.1, 0.09, C.cream);
};
const bedroll_cover: Draw = (p) => {
  const fx: LFx = (s) => (s.u < 0 ? null : s.y < -0.2 ? C.linen : undefined);
  p.box(-0.3, 0.3, -0.28, 0.76, 0.02, 0.1, C.greenD, fx);
  p.cap(0, -0.1, 0.1, 0, 0.45, 0.08, 0.21, C.greenD, 0.15, fx);
  p.cap(-0.07, 0.6, 0.11, 0.07, 0.6, 0.11, 0.1, C.greenD, 0.1, fx);
};

const table: Draw = (p, { w, h }) => {
  legs(p, w - 0.1, h - 0.14, 0.5, C.oakD, 0.05);
  p.box(-w / 2 + 0.12, w / 2 - 0.12, -h / 2 + 0.16, h / 2 - 0.16, 0.42, 0.5, C.oakD);
  p.box(-w / 2 + 0.04, w / 2 - 0.04, -h / 2 + 0.08, h / 2 - 0.08, 0.5, 0.57, C.oak, (s) => (s.nu > 0.5 && Math.abs(s.x) < 0.19 ? (Math.abs(s.x) > 0.14 ? C.mustard : C.red) : oakX(s)));
  p.cyl(0, 0, 0.58, 0.66, 0.1, C.clay, C.clayD, 0.15);
  p.ball(-0.05, 0.02, 0.69, 0.05, C.apple);
  p.ball(0.05, -0.02, 0.69, 0.05, C.leafL);
  p.ball(0.01, 0.06, 0.69, 0.045, C.mustard);
  if (w > 1.5) {
    p.disc(-w / 2 + 0.36, 0.08, 0.58, 0.13, C.white);
    p.disc(-w / 2 + 0.36, 0.08, 0.59, 0.07, C.bread, undefined, 0.8);
    p.cyl(w / 2 - 0.34, 0.1, 0.57, 0.69, 0.05, C.copper, C.ink);
  }
};

const chair: Draw = (p, L) => {
  legs(p, 0.52, 0.5, 0.32, C.oakD, 0.032, 0.04);
  p.box(-0.26, 0.26, -0.25, 0.25, 0.32, 0.37, C.oak, oakX);
  p.box(-0.2, 0.2, -0.18, 0.2, 0.37, 0.41, C.red, (s) => (Math.abs(s.x) > 0.16 || s.y > 0.16 ? C.redD : undefined));
  chairBack(p, L);
};
/** Also alone: over somebody who sits with the back to the camera. */
const chairBack: Draw = (p) => {
  for (const x of [-0.23, 0.23]) p.box(x - 0.03, x + 0.03, -0.27, -0.21, 0.32, 0.86, C.oakD);
  for (const u of [0.52, 0.72]) p.box(-0.22, 0.22, -0.265, -0.225, u, u + 0.09, C.oak);
};

/** Open shelves with goods: jars, bottles, boxes, folded cloth. */
const shelves = (top: number): Draw => (p, { w, h, seed }) => {
  const x0 = -w / 2 + 0.06;
  const x1 = w / 2 - 0.06;
  const y0 = -h / 2 + 0.03;
  const y1 = Math.min(h / 2 - 0.12, y0 + 0.5);
  p.box(x0, x1, y0, y0 + 0.04, 0, top, C.oakD, oakU);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const u = 0.08 + (i * (top - 0.12)) / (n - 1);
    p.box(x0, x1, y0, y1, u, u + 0.04, C.oak, oakX);
    if (i === n - 1) break;
    for (let x = x0 + 0.14; x < x1 - 0.1; x += 0.19) {
      const k = hn(x * 50, i, seed * 99);
      const y = y1 - 0.14;
      if (k < 0.12) continue;
      if (k < 0.42) p.cyl(x, y, u + 0.04, u + 0.2, 0.07, JARS[Math.floor(k * 100) % 6], C.linenD, 0.065);
      else if (k < 0.62) p.box(x - 0.08, x + 0.08, y - 0.1, y + 0.1, u + 0.04, u + 0.17, C.pine, pineX);
      else if (k < 0.8) bottle(p, x, y, u + 0.04, JARS[Math.floor(k * 77) % 6], 1.15);
      else for (let j = 0; j < 3; j++) p.box(x - 0.085, x + 0.085, y - 0.09, y + 0.09, u + 0.04 + j * 0.05, u + 0.085 + j * 0.05, BOOKS[(j * 3 + Math.floor(k * 50)) % 6]);
    }
  }
  for (const x of [x0, x1]) p.box(x - 0.03, x + 0.03, y0, y1, 0, top + 0.03, C.oak);
};

const bookshelf: Draw = (p, { w, h, seed }) => {
  const x0 = -w / 2 + 0.05;
  const x1 = w / 2 - 0.05;
  const y0 = -h / 2 + 0.03;
  const y1 = Math.min(h / 2 - 0.12, y0 + 0.5);
  p.box(x0, x1, y0, y0 + 0.05, 0, 1.55, C.walD);
  p.box(x0, x1, y0, y1, 0, 0.1, C.walD);
  for (let i = 0; i < 4; i++) {
    const u = 0.1 + i * 0.37;
    p.box(x0, x1, y0, y1, u, u + 0.03, C.wal);
    let x = x0 + 0.06;
    while (x < x1 - 0.09) {
      const k = hn(x * 90, i, seed * 77);
      const bw = 0.05 + k * 0.035;
      if (k > 0.93) {
        x += 0.09;
        continue;
      }
      const top = u + 0.23 + hn(x * 70, i, 3) * 0.1;
      p.box(x, x + bw, y0 + 0.06, y1 - 0.05, u + 0.03, top, BOOKS[Math.floor(hn(x * 130, i, 9) * BOOKS.length)], (s) => (s.ny > 0.7 && Math.abs(s.u - u - 0.09) < 0.012 ? C.gold : undefined));
      x += bw + 0.012;
    }
  }
  for (const x of w > 1.5 ? [x0, 0, x1] : [x0, x1]) p.box(x - 0.035, x + 0.035, y0, y1, 0, 1.55, C.wal, walU);
  p.box(x0 - 0.05, x1 + 0.05, y0 - 0.02, y1 + 0.04, 1.55, 1.63, C.walL);
  p.ball(x1 - 0.22, (y0 + y1) / 2, 1.73, 0.1, C.blue, (s) => (hn(s.x * 14, s.u * 14) > 0.6 ? C.green : undefined));
};

const wardrobe: Draw = (p, { w, h }) => {
  const x0 = -w / 2 + 0.07;
  const x1 = w / 2 - 0.07;
  const y0 = -h / 2 + 0.04;
  const y1 = Math.min(h / 2 - 0.1, y0 + 0.62);
  const half = (x1 - x0) / 2;
  p.box(x0, x1, y0, y1, 0.07, 1.5, C.wal, (s) => {
    if (s.ny < 0.7) return walU(s);
    if (Math.abs(s.x) < 0.012) return C.walD;
    const e = half / 2 - 0.09 - Math.abs(Math.abs(s.x) - half / 2);
    for (const [a, b] of [[0.2, 0.62], [0.74, 1.38]]) {
      const m = Math.min(e, s.u - a, b - s.u);
      if (m > 0) return m > 0.04 ? C.walL : C.walD;
    }
    return undefined;
  });
  p.box(x0 - 0.05, x1 + 0.05, y0 - 0.02, y1 + 0.05, 1.5, 1.6, C.walL);
  p.box(x0 - 0.03, x1 + 0.03, y0, y1 + 0.03, 0, 0.08, C.walD);
  for (const x of [-0.06, 0.06]) p.dot(x, y1 + 0.02, 0.72, C.gold, 2, 3);
  if (w > 1.5) p.box(x0 + 0.14, x0 + 0.62, y0 + 0.08, y1 - 0.1, 1.6, 1.78, C.leather, (s) => (Math.abs(Math.abs(s.x - x0 - 0.38) - 0.15) < 0.02 ? C.leatherD : undefined));
};

const rug: Draw = (p, { w, h, seed, arch }) => {
  const [a, b, c] = arch && arch !== 'human' ? [C.red, C.redD, C.gold] : [[C.red, C.redD, C.mustard], [C.blue, C.blueD, C.linen], [C.green, C.greenD, C.mustard], [C.purple, C.purpleD, C.linenD]][Math.floor(seed * 4) % 4];
  const X = w / 2 - 0.12;
  const Y = h / 2 - 0.1;
  p.quad([-X - 0.06, -Y, 0.004], [X + 0.06, -Y, 0.004], [X + 0.06, Y, 0.004], [-X - 0.06, Y, 0.004], a, (s) => {
    const ax = Math.abs(s.x);
    const ay = Math.abs(s.y);
    if (ax > X) return Math.floor((s.y + 10) * 22) % 2 ? C.linenD : null;
    const e = Math.min(X - ax, Y - ay);
    if (e < 0.05) return b;
    if (e < 0.085) return c;
    if (e < 0.2) return (Math.floor((s.x + 10) * 9) + Math.floor((s.y + 10) * 9)) % 2 ? b : undefined;
    if (e < 0.235) return c;
    const d = ax / (X - 0.24) + ay / (Y - 0.24);
    if (d < 0.22 || (d > 0.4 && d < 0.48) || (d > 0.92 && d < 1)) return c;
    if (d < 0.4) return b;
    return d > 1.12 && hn(ax * 11, ay * 11) > 0.55 ? b : undefined;
  });
};

const lamp: Draw = (p) => {
  p.cyl(0, 0, 0, 0.05, 0.17, C.ironD, C.iron, 0.14);
  p.cap(0, 0, 0.05, 0, 0, 1.12, 0.028, C.iron);
  p.cyl(0, 0, 1.08, 1.36, 0.2, C.lampM, C.cream, 0.12, (s) => (s.u < 1.105 || s.u > 1.34 ? C.mustard : undefined));
  p.glow(0, 0, 1.2, 26, C.lampM);
};

const plant: Draw = (p, { seed }) => {
  p.cyl(0, 0, 0, 0.3, 0.15, C.clay, C.soil, 0.21, (s) => (s.u > 0.25 ? C.clayD : undefined));
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + seed * 6;
    const k = 0.45 + hn(i, 3, seed * 50) * 0.6;
    const lx = Math.cos(a) * 0.3 * k;
    const ly = Math.sin(a) * 0.3 * k;
    const u = 0.52 + (1 - k * 0.5) * 0.55 * hn(i, 8);
    p.cap(0, 0, 0.3, lx * 0.6, ly * 0.6, u, 0.015, C.leafD);
    p.cap(lx * 0.45, ly * 0.45, u - 0.02, lx * 1.15, ly * 1.15, u + 0.05, 0.075, i % 3 ? C.leaf : C.leafL, 0.02);
  }
  p.cap(0, 0, 0.5, 0.02, 0, 0.98, 0.1, C.leaf, 0.03);
};

/** Pictures: hills under the sun, a ship, a portrait. x −1..1, v 0..1 up. */
const SCENES: ((x: number, v: number) => Mat)[] = [
  (x, v) => (v < 0.3 + 0.1 * Math.sin(x * 9) ? C.greenD : v < 0.42 + 0.22 * Math.max(0, 1 - Math.abs(x + 0.2) * 2.2) ? C.steelBlue : Math.hypot((x - 0.45) * 1.3, v - 0.78) < 0.13 ? C.mustard : C.glass),
  (x, v) => (v < 0.38 ? (Math.floor(v * 30 + Math.sin(x * 14)) % 3 ? C.blue : C.water) : Math.abs(x) < 0.32 && v < 0.5 ? C.oakD : Math.abs(x - 0.02) < 0.5 * (0.95 - v) && v > 0.52 && v < 0.88 ? C.cream : C.paperD),
  (x, v) => (Math.hypot(x, v - 0.6) < 0.2 ? C.linen : Math.hypot(x, v - 0.66) < 0.28 ? C.walD : v < 0.36 && Math.abs(x) < 0.55 - v * 0.6 ? C.redD : C.greenD),
];
/** Hangs at the back edge of its tile (the wall stands behind y = −h/2), facing the room. */
const painting: Draw = (p, { w, h, seed }) => {
  const y = -h / 2 + 0.015;
  const W = w / 2 - 0.13;
  const sc = SCENES[Math.floor(seed * 3) % 3];
  p.box(-W, W, y, y + 0.05, 0.88, 1.48, C.gold, (s) => (s.ny > 0.7 && Math.abs(s.x) < W - 0.055 && s.u > 0.935 && s.u < 1.425 ? sc(s.x / W, (s.u - 0.93) / 0.5) : undefined));
};
const trophy: Draw = (p, { h }) => {
  const y = -h / 2 + 0.02;
  p.box(-0.24, 0.24, y, y + 0.05, 0.86, 1.42, C.walD, (s) => (Math.abs(s.x) > 0.24 - Math.max(0, 1.02 - s.u) * 1.1 ? null : undefined));
  p.cap(0, y + 0.06, 1.1, 0, y + 0.24, 1.12, 0.13, C.leather, 0.085);
  p.cap(0, y + 0.24, 1.09, 0, y + 0.36, 1.05, 0.075, C.leather, 0.055);
  p.ball(0, y + 0.41, 1.06, 0.03, C.dark);
  for (const k of [-1, 1]) {
    p.dot(k * 0.07, y + 0.29, 1.17, C.dark, 2, 2);
    p.cap(k * 0.08, y + 0.1, 1.2, k * 0.24, y + 0.14, 1.36, 0.028, C.bone);
    p.cap(k * 0.24, y + 0.14, 1.36, k * 0.2, y + 0.16, 1.55, 0.022, C.bone, 0.012);
    p.cap(k * 0.17, y + 0.12, 1.29, k * 0.33, y + 0.2, 1.42, 0.02, C.bone, 0.01);
  }
};

const fireplace: Draw = (p, L) => {
  const X = L.w / 2 - 0.05;
  const y0 = -L.h / 2 + 0.01;
  const y1 = L.h / 2 - 0.18;
  const hole = Math.min(0.52, X - 0.2);
  p.box(-X, X, y0, y1, 0, 0.09, C.stoneD, stones);
  const front = y1 - 0.12;
  p.box(-X, X, y0, front, 0.09, 1.04, C.stone, (s) => {
    if (s.ny > 0.7 && Math.abs(s.x) < hole + 0.08) {
      const arch = 0.68 - 0.18 * (s.x / hole) ** 2;
      if (Math.abs(s.x) < hole && s.u < arch) return null;
      if (s.u < arch + 0.09) return C.stoneL;
    }
    return stones(s);
  });
  const back = y0 + 0.2;
  p.quad([-hole, back, 0.09], [hole, back, 0.09], [hole, back, 0.8], [-hole, back, 0.8], C.soot, (s) => (s.u < 0.3 && L.lit ? C.brickD : undefined));
  p.quad([-hole, back, 0.095], [hole, back, 0.095], [hole, front, 0.095], [-hole, front, 0.095], C.soot);
  p.cap(-hole * 0.5, front - 0.14, 0.15, hole * 0.46, front - 0.12, 0.15, 0.055, C.walD);
  p.cap(-hole * 0.4, front - 0.22, 0.17, hole * 0.42, front - 0.06, 0.24, 0.05, C.oakD);
  if (L.lit) for (let i = 0; i < 7; i++) p.dot(-hole * 0.42 + i * hole * 0.14, front - 0.08, 0.12 + (i % 2) * 0.05, C.ember, 2, 2, i === 3 ? 20 : 0);
  p.box(-X + 0.18, X - 0.18, y0, y0 + 0.4, 1.13, 2.05, C.stone, stones);
  p.box(-X - 0.03, X + 0.03, y0, front + 0.08, 1.04, 1.13, C.oak, oakX);
  candle(p, -X + 0.1, front - 0.08, 1.13);
  candle(p, X - 0.1, front - 0.08, 1.13);
};

/** Chest with a rounded lid and metal bands. big = the 2-tile home chest. */
const chestOf = (big: boolean): Draw => (p, L) => {
  const X = big ? L.w / 2 - 0.16 : 0.33;
  const Y = big ? 0.3 : 0.24;
  const u = big ? 0.42 : 0.34;
  const met = big ? C.gold : C.iron;
  const band = (x: number) => Math.abs(Math.abs(x) - X * 0.62) < 0.035 || X - Math.abs(x) < 0.035;
  p.box(-X, X, -Y, Y, 0.03, u, C.oak, (s) => (s.nu < 0.5 && (band(s.x) || s.u < 0.07) ? met : oakX(s)));
  const n = 8;
  const pt = (i: number): [number, number] => [-Math.cos((i / n) * Math.PI) * Y, u + Math.sin((i / n) * Math.PI) * Y * 0.75];
  for (let i = 0; i < n; i++) {
    const [a, ua] = pt(i);
    const [b, ub] = pt(i + 1);
    p.quad([-X, a, ua], [X, a, ua], [X, b, ub], [-X, b, ub], big ? C.walL : C.oakL, (s) => (band(s.x) ? met : undefined));
    for (const x of [-X, X]) p.quad([x, 0, u], [x, a, ua], [x, b, ub], [x, 0, u + 0.001], C.oakD);
  }
  p.box(-X, X, Y - 0.01, Y + 0.012, u - 0.02, u + 0.03, met);
  p.box(-0.07, 0.07, Y, Y + 0.035, u - 0.1, u + 0.06, C.gold, (s) => (Math.abs(s.x) < 0.02 && s.u < u - 0.01 ? C.dark : undefined));
};

const crate: Draw = (p, { w, seed }) => {
  const one = (x: number, y: number, u: number, k: number) =>
    p.box(x - k, x + k, y - k, y + k, u, u + k * 1.8, C.pine, (s) => {
      const a = Math.abs(s.nx) > 0.7 ? s.y - y : s.x - x;
      const flat = Math.abs(s.nu) > 0.7;
      const b = flat ? s.y - y : s.u - u - k * 0.9;
      if (k - Math.abs(a) < 0.055 || (flat ? k : k * 0.9) - Math.abs(b) < 0.055) return C.pineL;
      return Math.abs(a - b) < 0.04 ? C.pineL : Math.floor((a + 5) * 8) % 2 ? C.pineD : undefined;
    });
  const n = Math.max(1, Math.round(w));
  for (let i = 0; i < n; i++) one(-w / 2 + 0.5 + i, 0.02, 0, 0.34);
  if (seed > 0.45) one(-w / 2 + 0.44, -0.06, 0.612, 0.24);
};
const barrelAt = (p: Pen, x: number, y: number, top: Mat = C.oakD): void => {
  const fx: LFx = (s) => (Math.abs(s.u - 0.13) < 0.03 || Math.abs(s.u - 0.55) < 0.03 ? C.iron : Math.floor(s.t * 32) % 4 === 0 ? C.oakD : undefined);
  p.cyl(x, y, 0, 0.34, 0.23, C.oak, null, 0.29, fx);
  p.cyl(x, y, 0.34, 0.68, 0.29, C.oak, C.oakL, 0.23, fx);
  p.disc(x, y, 0.685, 0.18, top);
};
const barrel: Draw = (p, { w }) => {
  for (let i = 0; i < Math.max(1, Math.round(w)); i++) barrelAt(p, -w / 2 + 0.5 + i, 0);
};
const keg: Draw = (p) => {
  for (const x of [-0.24, 0.24]) p.box(x - 0.04, x + 0.04, -0.3, 0.3, 0, 0.2, C.oakD);
  const n = 16;
  const at = (i: number): [number, number] => [Math.cos((i / n) * Math.PI * 2) * 0.29, 0.44 + Math.sin((i / n) * Math.PI * 2) * 0.29];
  for (let i = 0; i < n; i++) {
    const [x, u] = at(i);
    const [X, U] = at(i + 1);
    p.quad([x, -0.32, u], [X, -0.32, U], [X, 0.32, U], [x, 0.32, u], C.oak, (s) => (Math.abs(Math.abs(s.y) - 0.21) < 0.035 ? C.iron : undefined));
  }
  p.plate(0, 0.322, 0.44, 0.27, C.oakL, (s) => (Math.abs(((s.x + 5) % 0.12) - 0.06) < 0.009 ? C.oakD : undefined));
  p.cap(0, 0.34, 0.3, 0, 0.44, 0.3, 0.025, C.brass);
  p.cap(0, 0.42, 0.3, 0, 0.42, 0.4, 0.018, C.brass);
};
const sack: Draw = (p, { seed }) => {
  const one = (x: number, y: number, k: number) => {
    p.cap(x, y, 0.16 * k, x, y, 0.34 * k, 0.21 * k, C.linenD, 0.15 * k, (s) => (s.u < 0 ? null : hn(s.x * 30, s.y * 30, s.u * 30) > 0.94 ? C.leather : undefined));
    p.cyl(x, y, 0.44 * k, 0.56 * k, 0.05 * k, C.linenD, C.linen, 0.1 * k);
    p.cap(x - 0.05, y + 0.04, 0.46 * k, x + 0.05, y + 0.04, 0.46 * k, 0.018, C.leatherD);
  };
  one(-0.16, -0.12, 1);
  one(0.17, 0.02, 0.9);
  if (seed > 0.3) one(-0.06, 0.22, 0.78);
};

// ---------------------------------------------------------------- models: crafting

const workbench: Draw = (p, { w, h, stage }) => {
  const t = workTop(p, w, h, stage);
  if (stage) toolBoard(p, w, h, stage, 0.8, 1.42);
  const X = w / 2;
  // vise, saw, plank being worked, mallet
  p.box(-X + 0.16, -X + 0.32, 0.12, 0.34, t, t + 0.13, C.iron);
  p.cap(-X + 0.24, 0.34, t + 0.06, -X + 0.24, 0.46, t + 0.06, 0.018, C.ironL);
  p.box(-X + 0.45, X - 0.5, -0.02, 0.14, t, t + 0.035, C.pineL, pineX);
  p.cap(X - 0.36, 0.14, t + 0.04, X - 0.18, -0.06, t + 0.04, 0.02, C.oakD);
  p.box(X - 0.45, X - 0.31, 0.1, 0.22, t, t + 0.1, C.walL);
  p.box(-X + 0.2, -X + 0.6, -0.1, 0.16, 0.18, 0.36, C.pine, pineX);
  if (stage >= 2) lantern(p, X - 0.2, -h / 2 + 0.28, t);
};

const saw_table: Draw = (p, { w, h, stage }) => {
  const t = workTop(p, w, h, stage, C.pine, pineX);
  p.plate(0.1, 0, t, 0.24, C.steel, (s) => (s.u < t ? null : Math.hypot(s.x - 0.1, s.u - t) < 0.05 ? C.ironD : Math.floor((Math.atan2(s.u - t, s.x - 0.1) * 14) / Math.PI) % 2 && Math.hypot(s.x - 0.1, s.u - t) > 0.21 ? null : undefined));
  // log on the left, planks stacked under and beside
  const X = w / 2;
  p.cap(-X + 0.12, -0.06, t + 0.12, -0.2, -0.06, t + 0.12, 0.11, C.walD);
  p.plate(-0.1, -0.06, t, 0.01, C.pineL);
  for (let i = 0; i < 3; i++) p.box(-X + 0.2, X - 0.25, -0.16, 0.14, 0.18 + i * 0.07, 0.235 + i * 0.07, i % 2 ? C.pineL : C.pine, pineX);
  p.disc(0.3, h / 2 - 0.1, 0.01, 0.16, C.pineL, (s) => (hn(s.x * 40, s.y * 40) > 0.55 ? null : undefined));
  if (stage >= 1) toolBoard(p, w, h, stage, 0.86, 1.42);
};

const loom: Draw = (p, { w, h, stage }) => {
  const X = w / 2 - 0.1;
  const Y = h / 2 - 0.16;
  for (const x of [-X, X]) {
    p.box(x - 0.05, x + 0.05, -Y - 0.05, -Y + 0.05, 0, 1.4, C.oak, oakU);
    p.box(x - 0.05, x + 0.05, Y - 0.05, Y + 0.05, 0, 0.62, C.oak);
    p.box(x - 0.04, x + 0.04, -Y, Y, 0.46, 0.54, C.oakD);
    p.box(x - 0.05, x + 0.05, -Y, Y, 0.02, 0.09, C.oakD);
  }
  p.box(-X, X, -Y - 0.04, -Y + 0.04, 1.3, 1.4, C.oakL, (s) => (stage && s.u < 1.33 ? TRIM[stage] : undefined));
  // warp threads and the finished cloth
  p.quad([-X + 0.07, Y, 0.56], [X - 0.07, Y, 0.56], [X - 0.07, -Y + 0.04, 1.3], [-X + 0.07, -Y + 0.04, 1.3], C.linen, (s) => {
    if (s.u < 0.86) {
      const k = Math.floor((s.u + 5) * 16) % 5;
      return k === 0 ? C.mustard : k === 2 ? C.redD : C.red;
    }
    return Math.floor((s.x + 5) * 20) % 2 ? null : undefined;
  });
  p.cap(-X, Y, 0.55, X, Y, 0.55, 0.06, C.walL);
  p.cap(-X + 0.02, 0.02, 0.93, X - 0.02, 0.02, 0.93, 0.025, C.oakD);
};
const tailor_shop: Draw = (p, L) => {
  const { w, h, stage } = L;
  const t = workTop(p, w, h, stage, C.pineL, pineX);
  const X = w / 2;
  // cloth rolls, a jacket on a dress form, scissors, thread
  for (let i = 0; i < 3 + Math.min(2, stage); i++) p.cap(-X + 0.2 + i * 0.14, -0.26, t + 0.06, -X + 0.2 + i * 0.14, 0.16, t + 0.06, 0.062, [C.red, C.blue, C.mustard, C.green, C.purple][i]);
  p.box(0.02, 0.44, -0.08, 0.28, t, t + 0.025, C.blue, (s) => ((s.x - 0.02) + (s.y + 0.08) < 0.12 ? null : undefined));
  p.cap(0.12, 0.2, t + 0.04, 0.3, 0.06, t + 0.04, 0.014, C.steel);
  p.cap(0.12, 0.08, t + 0.04, 0.3, 0.2, t + 0.04, 0.014, C.ironL);
  for (let i = 0; i < 3; i++) p.cyl(X - 0.3 + (i % 2) * 0.1, 0.22 - i * 0.1, t, t + 0.08, 0.035, [C.red, C.teal, C.mustard][i], C.pine);
  p.cap(X - 0.22, -0.24, t, X - 0.22, -0.24, t + 0.2, 0.02, C.oakD);
  p.cap(X - 0.22, -0.24, t + 0.26, X - 0.22, -0.24, t + 0.52, 0.12, C.linen, 0.15);
  p.cap(X - 0.22, -0.24, t + 0.62, X - 0.22, -0.24, t + 0.7, 0.045, C.walL);
  if (stage >= 2) lantern(p, -0.02, -h / 2 + 0.24, t);
};

/** Glassware for the alchemist: round flask on a burner, tubes, coloured bottles. */
const alchemy_lab: Draw = (p, { w, h, stage }) => {
  const t = workTop(p, w, h, stage, C.wal, walX);
  const X = w / 2;
  p.box(-X + 0.14, X - 0.14, -h / 2 + 0.05, -h / 2 + 0.26, 1.02, 1.06, C.wal, walX);
  for (const x of [-X + 0.14, X - 0.14]) p.box(x - 0.03, x + 0.03, -h / 2 + 0.05, -h / 2 + 0.26, t, 1.32, C.walD);
  for (let i = 0; i < 5 + stage; i++) bottle(p, -X + 0.27 + (i * (w - 0.54)) / (4 + stage), -h / 2 + 0.17, 1.06, JARS[i % 6], 1 + 0.35 * hn(i, 4));
  // burner + flask
  for (const a of [0, 2.1, 4.2]) p.cap(-0.3 + Math.cos(a) * 0.1, 0.06 + Math.sin(a) * 0.1, t, -0.3 + Math.cos(a) * 0.06, 0.06 + Math.sin(a) * 0.06, t + 0.13, 0.012, C.ironD);
  p.dot(-0.3, 0.06, t + 0.05, C.ember, 3, 2, 8);
  p.ball(-0.3, 0.06, t + 0.25, 0.13, C.glass, (s) => (s.u < t + 0.27 ? C.venom : undefined));
  p.cap(-0.3, 0.06, t + 0.36, -0.3, 0.06, t + 0.47, 0.035, C.glass);
  p.cap(-0.3, 0.06, t + 0.47, 0.06, 0.04, t + 0.4, 0.018, C.glassD);
  p.cap(0.06, 0.04, t + 0.4, 0.12, 0.04, t + 0.2, 0.018, C.glassD);
  p.ball(0.12, 0.04, t + 0.09, 0.09, C.glass, (s) => (s.u < t + 0.1 ? C.violet : undefined));
  // mortar, herbs, open book
  p.cyl(X - 0.3, 0.16, t, t + 0.09, 0.055, C.stone, C.stoneD, 0.085);
  p.cap(X - 0.3, 0.16, t + 0.08, X - 0.22, 0.12, t + 0.2, 0.018, C.stoneL);
  p.box(0.34, 0.6, -0.12, 0.08, t, t + 0.03, C.paper, (s) => (Math.abs(s.x - 0.47) < 0.012 ? C.leatherD : s.nu > 0.5 && Math.floor((s.y + 5) * 28) % 3 === 0 && Math.abs(Math.abs(s.x - 0.47) - 0.07) < 0.045 ? C.ink : undefined));
  if (stage >= 3) p.glow(-0.3, 0.06, t + 0.25, 16, C.venom);
};

/** Brick stove with a pot, hood and a cutting board. */
const cook_station: Draw = (p, { w, h, stage, lit }) => {
  const X = w / 2 - 0.05;
  const Y = h / 2 - 0.1;
  p.box(-X, 0.06, -Y, Y, 0, 0.62, C.brick, (s) => {
    if (s.ny > 0.7 && Math.abs(s.x + X / 2) < 0.24 && s.u > 0.1 && s.u < 0.42) return Math.abs(s.x + X / 2) > 0.2 || s.u > 0.38 || s.u < 0.13 ? C.ironD : lit && s.u < 0.25 ? (hn(s.x * 24, s.u * 24) > 0.45 ? C.coal : C.redD) : C.soot;
    return bricks(s);
  });
  p.box(-X - 0.02, 0.08, -Y - 0.02, Y + 0.02, 0.62, 0.68, C.ironD, (s) => (stage && s.nu < 0.5 ? TRIM[stage] : undefined));
  p.box(-X + 0.12, -0.12, -Y, -Y + 0.32, 0.68, 1.9, C.brick, bricks);
  p.cyl(-X * 0.5, 0.1, 0.68, 0.92, 0.17, C.iron, C.bread, 0.19, (s) => (s.u > 0.89 ? C.ironL : undefined));
  p.ball(-X * 0.5 + 0.06, 0.13, 0.92, 0.035, C.apple);
  p.ball(-X * 0.5 - 0.07, 0.08, 0.92, 0.035, C.leafL);
  // counter with board, knife, bread, meat
  p.box(0.08, X, -Y, Y, 0, 0.6, C.oak, (s) => (s.ny > 0.7 && s.u > 0.08 && s.u < 0.52 && s.x > 0.14 && s.x < X - 0.06 ? (s.u > 0.12 && s.u < 0.48 && s.x > 0.18 && s.x < X - 0.1 ? C.oakL : C.oakD) : undefined));
  p.box(0.06, X + 0.03, -Y - 0.02, Y + 0.03, 0.6, 0.67, C.pineL, pineX);
  p.box(0.2, 0.62, 0, 0.26, 0.67, 0.7, C.walL);
  p.cap(0.3, 0.12, 0.76, 0.46, 0.14, 0.76, 0.07, C.bread);
  p.cap(0.54, 0.22, 0.72, 0.6, 0.06, 0.72, 0.012, C.steel);
  for (let i = 0; i < 2 + stage; i++) p.cyl(X - 0.12 - i * 0.13, -Y + 0.12, 0.67, 0.82, 0.05, JARS[i % 6], C.linenD);
  if (stage) {
    p.cap(0.14, -Y + 0.05, 1.3, X, -Y + 0.05, 1.3, 0.018, C.ironD);
    for (let i = 0; i < 1 + stage; i++) {
      const x = 0.24 + (i * (X - 0.32)) / Math.max(1, stage);
      p.cap(x, -Y + 0.06, 1.28, x, -Y + 0.06, 1.14, 0.012, C.ironD);
      p.plate(x, -Y + 0.08, 1.06, 0.075, i % 2 ? C.copper : C.iron);
    }
  }
};

/** Smithy: stone hearth with hood and coals, anvil, quench barrel, tools. 2 × 2 (or 1–2 × 1 as a furnace prop). */
const forge: Draw = (p, L) => {
  const { w, h, stage, lit } = L;
  const X = w / 2 - 0.05;
  const y0 = -h / 2 + 0.04;
  const deep = h > 1.5 ? 0.98 : h - 0.14;
  const y1 = y0 + deep;
  const stoneM = stage >= 3 ? C.slate : C.stone;
  const st = stage >= 3 ? slates : stones;
  const hx = w > 1.5 ? -X + 1.12 : X;
  const cx = (-X + hx) / 2;
  p.box(-X, hx, y0, y1, 0, 0.56, stoneM, (s) => (s.ny > 0.7 && Math.abs(s.x - cx) < 0.26 && s.u > 0.08 && s.u < 0.36 ? (s.u > 0.33 ? C.ironD : C.soot) : st(s)));
  p.box(-X - 0.02, hx + 0.02, y0, y1 + 0.03, 0.56, 0.63, stage ? TRIM[Math.min(3, stage)] : C.stoneD);
  p.quad([-X + 0.12, y0 + 0.14, 0.64], [hx - 0.12, y0 + 0.14, 0.64], [hx - 0.12, y1 - 0.1, 0.64], [-X + 0.12, y1 - 0.1, 0.64], C.soot, (s) => {
    const n = hn(s.x * 17, s.y * 17, 2);
    return lit && n > 0.42 ? (stage >= 4 ? (n > 0.8 ? C.btnW : C.runeA) : n > 0.8 ? C.coalHot : C.coal) : n < 0.2 ? C.dark : undefined;
  }, 0.4);
  if (lit) p.glow(cx, y0 + deep * 0.55, 0.66, 34, stage >= 4 ? C.arc : C.ember);
  // hood on two posts, narrowing into the chimney
  for (const x of [-X + 0.05, hx - 0.05]) p.box(x - 0.04, x + 0.04, y1 - 0.16, y1 - 0.08, 0.63, 1.12, C.ironD);
  const a: V3[] = [[-X, y0, 1.12], [hx, y0, 1.12], [hx, y1 - 0.06, 1.12], [-X, y1 - 0.06, 1.12]];
  const b: V3[] = [[cx - 0.2, y0, 1.56], [cx + 0.2, y0, 1.56], [cx + 0.2, y0 + 0.34, 1.56], [cx - 0.2, y0 + 0.34, 1.56]];
  const hood = stage >= 2 ? C.hoodC : C.hood;
  for (let i = 0; i < 4; i++) p.quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i], hood, (s) => (s.u < 1.17 ? (stage ? TRIM[stage] : C.iron) : undefined));
  p.box(cx - 0.2, cx + 0.2, y0, y0 + 0.34, 1.56, 2.1, stoneM, st);
  if (h > 1.5) {
    anvilAt(p, -0.28, h / 2 - 0.42, stage);
    barrelAt(p, X - 0.34, h / 2 - 0.42, C.waterF);
    // bellows beside the hearth
    p.box(hx + 0.12, X - 0.08, y0 + 0.16, y0 + 0.56, 0.28, 0.34, C.oakD);
    p.cap(hx + 0.2, y0 + 0.36, 0.42, X - 0.2, y0 + 0.36, 0.46, 0.13, C.leather, 0.17);
    p.box(hx + 0.12, X - 0.08, y0 + 0.16, y0 + 0.56, 0.56, 0.61, C.oak, oakX);
    for (const x of [hx + 0.16, X - 0.12]) p.box(x - 0.03, x + 0.03, y0 + 0.32, y0 + 0.4, 0, 0.28, C.oakD);
    if (stage) {
      p.box(hx + 0.08, X, y0, y0 + 0.05, 0.98, 1.5, C.oakD, oakX);
      for (let i = 0; i < 1 + stage; i++) {
        const x = hx + 0.17 + (i * (X - hx - 0.26)) / stage;
        p.cap(x, y0 + 0.08, 1.42, x, y0 + 0.08, 1.12, 0.014, C.oakL);
        p.box(x - 0.05, x + 0.05, y0 + 0.06, y0 + 0.11, 1.12, 1.2, i % 2 ? C.steel : C.iron);
      }
    }
  }
};
const anvil: Draw = (p, L) => anvilAt(p, 0, 0, L.stage);

/** Lectern table on a rune ring. Works from 1 × 1 up. */
const enchant_table: Draw = (p, { w, h, stage }) => {
  const R = Math.min(w, h) / 2 - 0.06;
  runeRing(p, R, C.runeA);
  p.cyl(0, 0, 0, 0.14, 0.34, C.slate, C.slateD, 0.32, slates);
  p.cyl(0, 0, 0.14, 0.52, 0.17, C.purpleD, null, 0.14, (s) => (Math.floor(s.t * 16) % 4 === 0 ? C.gold : undefined));
  p.cyl(0, 0, 0.52, 0.62, 0.3, C.slate, C.purple, 0.36, (s) => (s.u > 0.59 ? (stage ? TRIM[Math.min(3, stage)] : C.gold) : undefined));
  p.box(-0.21, 0.21, -0.13, 0.13, 0.63, 0.67, C.paper, (s) => (s.nu < 0.5 ? C.redD : Math.abs(s.x) < 0.012 ? C.leatherD : Math.floor((s.y + 5) * 26) % 3 === 0 && Math.abs(Math.abs(s.x) - 0.11) < 0.07 ? C.arc : undefined));
  const n = 3 + stage;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.5;
    const x = Math.cos(a) * (R - 0.1);
    const y = Math.sin(a) * (R - 0.1);
    p.cyl(x, y, 0, 0.34, 0.06, C.slateD, C.slate, 0.05);
    crystal(p, x, y, 0.4, 0.075, i % 2 ? C.cyan : C.arc);
  }
  crystal(p, 0, 0, 1.0, 0.13 + stage * 0.012, C.arc);
  p.glow(0, 0, 1.1, 22, C.arc);
};
const enchant_circle: Draw = (p, { w, h }) => {
  const R = Math.min(w, h) / 2 - 0.05;
  runeRing(p, R, C.runeC);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + 0.4;
    candle(p, Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, 0);
  }
};

const summon_altar: Draw = (p, { w, h, stage }) => {
  const k = Math.min(w, h) / 2 - 0.08;
  runeRing(p, k + 0.02, C.runeV);
  p.box(-k * 0.62, k * 0.62, -k * 0.62, k * 0.62, 0, 0.13, C.slateD, slates);
  p.box(-k * 0.48, k * 0.48, -k * 0.4, k * 0.4, 0.13, 0.56, C.slate, (s) => (s.ny > 0.7 && Math.hypot(s.x, s.u - 0.34) < 0.13 && Math.hypot(s.x, s.u - 0.34) > 0.085 ? C.violet : slates(s)));
  p.box(-k * 0.56, k * 0.56, -k * 0.48, k * 0.48, 0.56, 0.65, C.slateD, (s) => (s.nu > 0.5 && Math.abs(s.x) < 0.16 ? C.purpleD : stage && s.nu < 0.5 ? TRIM[stage] : undefined));
  // skull, candles
  p.ball(0, 0.02, 0.77, 0.115, C.bone);
  p.box(-0.055, 0.055, 0.02, 0.12, 0.65, 0.72, C.bone);
  for (const x of [-0.045, 0.045]) p.dot(x, 0.13, 0.77, C.violet, 2, 2, 5);
  for (const x of [-1, 1]) candle(p, x * k * 0.42, 0.06, 0.65);
  const n = 2 + Math.min(2, stage);
  for (let i = 0; i < n; i++) {
    const x = (i % 2 ? 1 : -1) * k * 0.84;
    const y = (i < 2 ? -1 : 1) * k * 0.78;
    p.cyl(x, y, 0, i < 2 ? 0.95 : 0.62, 0.095, C.slateD, C.slate, 0.07, slates);
    crystal(p, x, y, i < 2 ? 1.0 : 0.67, 0.08, C.violet);
  }
  p.glow(0, 0, 0.8, 26, C.violet);
};
const altar: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.08;
  const Y = h / 2 - 0.12;
  p.box(-X, X, -Y, Y, 0, 0.12, C.stoneD, stones);
  p.box(-X + 0.1, X - 0.1, -Y + 0.08, Y - 0.08, 0.12, 0.62, C.stone, stones);
  p.box(-X + 0.03, X - 0.03, -Y + 0.03, Y - 0.03, 0.62, 0.7, C.stoneL, (s) => (Math.abs(s.x) < X * 0.42 ? (Math.abs(s.x) > X * 0.34 ? C.gold : C.red) : undefined));
  p.quad([-X * 0.42, Y - 0.025, 0.28], [X * 0.42, Y - 0.025, 0.28], [X * 0.42, Y - 0.025, 0.7], [-X * 0.42, Y - 0.025, 0.7], C.red, (s) => (Math.abs(s.x) > X * 0.34 || s.u < 0.32 ? C.gold : undefined));
  candle(p, -X + 0.16, 0, 0.7);
  candle(p, X - 0.16, 0, 0.7);
  p.cyl(0, 0, 0.7, 0.76, 0.06, C.gold, null, 0.02);
  p.cyl(0, 0, 0.76, 0.92, 0.03, C.gold, C.redD, 0.09);
};

const jewel_bench: Draw = (p, { w, h, stage }) => {
  const t = workTop(p, w, h, stage, C.walL, walX);
  const X = w / 2;
  // velvet tray with gems, magnifier, small drawers
  p.box(-0.3, 0.26, -0.06, 0.24, t, t + 0.03, C.purpleD, (s) => (s.nu > 0.5 && (Math.abs(s.x + 0.02) > 0.25 || Math.abs(s.y - 0.09) > 0.12) ? C.gold : undefined));
  for (let i = 0; i < 5 + stage * 2; i++) p.dot(-0.22 + (i % 5) * 0.1, 0.02 + Math.floor(i / 5) * 0.08, t + 0.05, [C.cyan, C.alarm, C.venom, C.violet, C.fire][i % 5], 2, 2, i < 3 ? 5 : 0);
  p.box(-X + 0.12, -X + 0.56, -h / 2 + 0.12, -h / 2 + 0.38, t, t + 0.42, C.wal, (s) => (s.ny > 0.7 ? (((s.u - t) % 0.14) < 0.02 || Math.abs(s.x + X - 0.34) < 0.012 ? C.walD : ((s.u - t) % 0.14) > 0.06 && ((s.u - t) % 0.14) < 0.095 && Math.abs(Math.abs(s.x + X - 0.34) - 0.11) < 0.02 ? C.gold : undefined) : undefined));
  p.cap(X - 0.26, -0.14, t, X - 0.26, -0.14, t + 0.34, 0.018, C.brass);
  p.cap(X - 0.26, -0.14, t + 0.34, X - 0.42, 0.04, t + 0.3, 0.015, C.brass);
  p.disc(X - 0.45, 0.07, t + 0.29, 0.1, C.glass, (s) => (Math.hypot(s.x - X + 0.45, s.y - 0.07) > 0.078 ? C.brass : undefined));
  p.cap(X - 0.24, 0.2, t + 0.02, X - 0.14, 0.02, t + 0.02, 0.014, C.steel);
  if (stage) lantern(p, -0.02, -h / 2 + 0.26, t);
  if (stage >= 3) crystal(p, 0.3, -h / 2 + 0.26, t, 0.075, C.cyan);
};

// ---------------------------------------------------------------- models: shops, workplaces, public buildings

const counter: Draw = (p, { w, h, seed }) => {
  const X = w / 2 - 0.02;
  const Y = h / 2 - 0.14;
  p.box(-X, X, -Y, Y, 0, 0.66, C.oak, (s) => {
    if (s.ny < 0.7) return oakU(s);
    const k = ((s.x + X) % 0.66) / 0.66;
    const e = Math.min(k, 1 - k) * 0.66;
    return e < 0.05 || s.u < 0.1 || s.u > 0.58 ? undefined : e < 0.09 || s.u < 0.14 || s.u > 0.54 ? C.oakD : C.oakL;
  });
  p.box(-X - 0.02, X + 0.02, -Y - 0.03, Y + 0.05, 0.66, 0.74, C.walL, walX);
  const spots = Math.max(1, Math.round(w));
  for (let i = 0; i < spots; i++) {
    const x = -w / 2 + 0.5 + i;
    const k = Math.floor(hn(i, 7, seed * 90) * 4);
    if (k === 0) {
      p.cap(x, 0, 0.74, x, 0, 0.98, 0.018, C.brass);
      p.cap(x - 0.18, 0, 0.98, x + 0.18, 0, 0.98, 0.014, C.brass);
      for (const d of [-0.18, 0.18]) p.cyl(x + d, 0, 0.82, 0.86, 0.04, C.brass, C.gold, 0.08);
    } else if (k === 1) {
      book(p, x - 0.08, 0.02, 0.74, C.redD);
      p.cyl(x + 0.18, -0.04, 0.74, 0.8, 0.035, C.ink, C.dark);
    } else if (k === 2) {
      for (let j = 0; j < 4; j++) p.dot(x - 0.1 + j * 0.06, 0.08 - (j % 2) * 0.05, 0.76, C.gold, 2, 2);
      p.cap(x + 0.14, -0.05, 0.8, x + 0.14, -0.05, 0.84, 0.07, C.leather, 0.05);
    } else {
      bottle(p, x - 0.1, 0, 0.74, C.teal, 1.3);
      bottle(p, x + 0.08, 0.05, 0.74, C.red, 1.3);
    }
  }
};

const cauldron: Draw = (p, L) => {
  for (let i = 0; i < 3; i++) p.cap(Math.cos(i * 2.1) * 0.2, Math.sin(i * 2.1) * 0.2, 0, Math.cos(i * 2.1) * 0.18, Math.sin(i * 2.1) * 0.18, 0.2, 0.03, C.ironD);
  p.cap(-0.2, 0.04, 0.04, 0.2, -0.04, 0.04, 0.04, C.walD);
  if (L.lit) p.dot(0.05, 0.2, 0.07, C.ember, 4, 2, 9);
  p.cap(0, 0, 0.34, 0, 0, 0.36, 0.3, C.ironD, 0.3, (s) => (s.u > 0.52 ? null : undefined));
  p.cyl(0, 0, 0.5, 0.56, 0.27, C.iron, null, 0.31);
  p.disc(0, 0, 0.53, 0.26, C.venomF, (s) => (hn(s.x * 12, s.y * 12) > 0.75 ? C.venomL : undefined));
  p.glow(0, 0, 0.6, 14, C.venom);
};

const weapon_rack: Draw = (p, { w, h, seed }) => {
  const X = w / 2 - 0.1;
  const y = -h / 2 + 0.16;
  for (const x of [-X, X]) p.box(x - 0.04, x + 0.04, y - 0.06, y + 0.28, 0, 0.1, C.oakD);
  for (const x of [-X, X]) p.box(x - 0.035, x + 0.035, y - 0.04, y + 0.03, 0, 1.15, C.oak);
  for (const u of [0.42, 1.0]) p.box(-X, X, y - 0.03, y + 0.05, u, u + 0.08, C.oakD);
  const n = Math.max(3, Math.round(w * 3.2));
  for (let i = 0; i < n; i++) {
    const x = -X + 0.12 + (i * (X * 2 - 0.24)) / (n - 1);
    const z = y + 0.09;
    const k = Math.floor(hn(i, 2, seed * 60) * 4);
    if (k === 0) {
      p.quad([x - 0.035, z, 0.3], [x + 0.035, z, 0.3], [x + 0.035, z, 0.95], [x - 0.035, z, 0.95], C.steel, (s) => (Math.abs(s.x - x) < 0.01 ? C.ironL : s.u < 0.3 + Math.abs(s.x - x) * 1.6 ? null : undefined));
      p.box(x - 0.09, x + 0.09, z - 0.02, z + 0.03, 0.95, 1.0, C.gold);
      p.cap(x, z, 1.0, x, z, 1.16, 0.02, C.leatherD);
    } else if (k === 1) {
      p.cap(x, z, 0.08, x, z, 1.35, 0.02, C.oakL);
      p.cap(x, z, 1.35, x, z, 1.55, 0.045, C.steel, 0.008);
    } else if (k === 2) {
      p.cap(x, z, 0.12, x, z, 1.12, 0.024, C.oakL);
      p.quad([x, z + 0.02, 1.14], [x + 0.17, z + 0.02, 1.2], [x + 0.17, z + 0.02, 0.86], [x, z + 0.02, 0.96], C.ironL);
    } else {
      p.cap(x, z, 0.12, x, z, 1.05, 0.026, C.oakL);
      p.box(x - 0.09, x + 0.09, z - 0.04, z + 0.05, 1.0, 1.14, C.iron);
    }
  }
};

const armor_stand: Draw = (p) => {
  p.cyl(0, 0, 0, 0.06, 0.2, C.oakD, C.oak);
  p.cap(0, 0, 0.06, 0, 0, 0.9, 0.035, C.oakD);
  p.cap(0, 0, 0.62, 0, 0, 0.86, 0.15, C.steel, 0.19, (s) => (Math.abs(s.x) < 0.015 && s.ny > 0 ? C.iron : s.u < 0.6 ? C.leather : undefined));
  for (const k of [-1, 1]) {
    p.ball(k * 0.24, 0, 0.93, 0.095, C.steel, (s) => (s.u < 0.89 ? C.gold : undefined));
    p.cap(k * 0.09, 0.03, 0.32, k * 0.1, 0.03, 0.54, 0.075, C.leather, 0.09);
  }
  p.ball(0, 0, 1.17, 0.125, C.steel, (s) => (s.ny > 0.3 && Math.abs(s.u - 1.16) < 0.025 ? C.dark : Math.abs(s.x) < 0.02 && s.nu > 0.1 ? C.gold : undefined));
  p.cap(0, -0.02, 1.3, 0, -0.12, 1.4, 0.035, C.red, 0.055);
};

const map_table: Draw = (p, { w, h }) => {
  legs(p, w - 0.1, h - 0.12, 0.54, C.walD, 0.055);
  const X = w / 2 - 0.05;
  const Y = h / 2 - 0.08;
  p.box(-X, X, -Y, Y, 0.54, 0.62, C.wal, walX);
  p.quad([-X + 0.1, -Y + 0.07, 0.625], [X - 0.1, -Y + 0.07, 0.625], [X - 0.1, Y - 0.07, 0.625], [-X + 0.1, Y - 0.07, 0.625], C.paper, (s) => {
    const n = Math.sin(s.x * 5 + 1) * 0.12 + Math.sin(s.x * 11) * 0.05;
    if (Math.abs(s.y - n) < 0.02) return C.water;
    if (Math.hypot(s.x - X * 0.45, s.y + 0.1) < 0.1) return C.leafL;
    if (Math.hypot(s.x + X * 0.45, s.y - 0.14) < 0.07) return C.paperD;
    return Math.abs(s.x - s.y * 0.6 - 0.1) < 0.012 && Math.floor((s.y + 5) * 16) % 2 ? C.redD : undefined;
  }, 0.3);
  for (const [x, y, m] of [[-X * 0.45, 0.1, C.red], [X * 0.45, -0.1, C.blue], [0.1, 0.12, C.mustard]] as [number, number, Mat][]) {
    p.cap(x, y, 0.63, x, y, 0.74, 0.01, C.dark);
    p.box(x, x + 0.09, y - 0.01, y + 0.01, 0.7, 0.77, m);
  }
  candle(p, -X + 0.1, -Y + 0.1, 0.62);
  p.cap(X - 0.2, Y - 0.12, 0.66, X - 0.05, -Y + 0.14, 0.66, 0.035, C.paperD);
};

const deskOf = (school: boolean): Draw => (p, { w, h, seed }) => {
  const X = w / 2 - (school ? 0.14 : 0.05);
  const Y = h / 2 - 0.16;
  const t = school ? 0.46 : 0.54;
  if (school) legs(p, X * 2, Y * 2, t, C.ironD, 0.028, 0.05);
  else for (const s of [-1, 1]) p.box(s > 0 ? X - 0.32 : -X, s > 0 ? X : -X + 0.32, -Y, Y, 0, t, C.wal, (q) => (Math.abs(q.ny) > 0.7 ? ((q.u % 0.18) < 0.022 ? C.walD : Math.abs((q.u % 0.18) - 0.1) < 0.016 && Math.abs(Math.abs(q.x) - X + 0.16) < 0.04 ? C.gold : undefined) : undefined));
  p.box(-X - 0.02, X + 0.02, -Y - 0.02, Y + 0.02, t, t + 0.06, school ? C.pine : C.walL, school ? pineX : walX);
  p.box(-0.14, 0.12, -0.08, 0.12, t + 0.06, t + 0.075, C.paper, (s) => (s.nu > 0.5 && Math.floor((s.y + 5) * 26) % 3 === 0 && Math.abs(s.x) < 0.09 ? C.ink : undefined));
  book(p, X - 0.14, -0.06, t + 0.06, BOOKS[Math.floor(seed * 9)]);
  if (!school) {
    book(p, X - 0.13, -0.05, t + 0.105, C.green);
    p.cyl(-X + 0.14, -0.1, t + 0.06, t + 0.09, 0.07, C.brass, C.gold, 0.05);
    p.cap(-X + 0.14, -0.1, t + 0.09, -X + 0.14, -0.1, t + 0.28, 0.015, C.brass);
    p.cap(-X + 0.08, -0.08, t + 0.3, -X + 0.24, -0.04, t + 0.3, 0.055, C.green);
    p.glow(-X + 0.16, -0.02, t + 0.24, 14, C.lampM);
    p.cap(0.16, 0.1, t + 0.08, 0.24, 0, t + 0.18, 0.01, C.white);
  }
};

const blackboard: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.08;
  const y = -h / 2 + 0.12;
  for (const x of [-X + 0.1, X - 0.1]) p.cap(x, y, 0, x, y, 0.6, 0.03, C.oakD);
  p.box(-X, X, y - 0.03, y + 0.04, 0.52, 1.44, C.oak, (s) => {
    if (s.ny < 0.7 || X - Math.abs(s.x) < 0.05 || s.u < 0.58 || s.u > 1.39) return undefined;
    const line = Math.floor((s.u - 0.58) / 0.13);
    const v = ((s.u - 0.58) / 0.13) % 1;
    if (line > 0 && line < 6 && v > 0.35 && v < 0.62 && s.x < X * (0.2 + 0.6 * hn(line, 4)) && hn(s.x * 30, line, 6) > 0.35) return C.chalk;
    return C.board;
  });
  p.box(-X, X, y + 0.04, y + 0.1, 0.5, 0.54, C.oakL);
  p.dot(0.1, y + 0.08, 0.57, C.chalk, 4, 1);
};

const medical_bed: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.12;
  const Y = h / 2 - 0.1;
  for (const x of [-X, X]) for (const y of [-Y, Y]) {
    p.cap(x, y, 0.06, x, y, y < 0 ? 0.78 : 0.62, 0.022, C.ironL);
    p.ball(x, y, 0.05, 0.045, C.dark);
  }
  p.box(-X, X, -Y, Y, 0.28, 0.33, C.iron);
  p.box(-X + 0.02, X - 0.02, -Y + 0.03, Y - 0.03, 0.33, 0.44, C.white);
  p.box(-X, X, -Y + 0.68, Y - 0.02, 0.3, 0.47, C.teal, (s) => (s.nu > 0.5 && s.y < -Y + 0.78 ? C.white : undefined));
  p.cap(-0.16, -Y + 0.22, 0.49, 0.16, -Y + 0.22, 0.49, 0.085, C.white);
  for (const [y, u] of [[-Y, 0.72], [-Y, 0.56], [Y, 0.56]]) p.cap(-X, y, u, X, y, u, 0.018, C.ironL);
};

/** Doors of cabinets, lockers, machines: a front painted by `face(x, u)` over a plain box. */
const cabinet = (hgt: number, m: Mat, face: (x: number, u: number, X: number) => Mat | undefined, extra?: Draw): Draw => (p, L) => {
  const X = L.w / 2 - 0.08;
  const y0 = -L.h / 2 + 0.04;
  const y1 = Math.min(L.h / 2 - 0.12, y0 + 0.66);
  p.box(-X, X, y0, y1, 0.04, hgt, m, (s) => (s.ny > 0.7 ? face(s.x, s.u, X) : undefined));
  extra?.(p, L);
};
const medicine_cabinet = cabinet(1.35, C.white, (x, u, X) => {
  if (Math.abs(x) < 0.012 || u < 0.09) return C.whiteD;
  if (u > 0.62 && u < 1.28 && X - Math.abs(x) > 0.05 && Math.abs(x) > 0.04) {
    const v = (u - 0.62) % 0.22;
    return v < 0.025 ? C.whiteD : v < 0.14 && hn(x * 18, u * 4.5) > 0.35 ? JARS[Math.floor(hn(x * 18, u * 4.5, 2) * 6)] : C.glass;
  }
  if (u > 0.18 && u < 0.5 && ((Math.abs(x) < 0.05 && Math.abs(u - 0.34) < 0.13) || (Math.abs(u - 0.34) < 0.045 && Math.abs(x) < 0.15))) return C.red;
  return undefined;
});
const locker = cabinet(1.45, C.steelBlue, (x, u, X) => {
  const n = Math.max(2, Math.round(X * 2 / 0.4));
  const k = ((x + X) / (X * 2)) * n;
  const f = k - Math.floor(k);
  if (f < 0.05 || f > 0.95 || u < 0.09 || u > 1.41) return C.steelBlueD;
  if (u > 1.14 && u < 1.32 && f > 0.25 && f < 0.75) return Math.floor(u * 30) % 2 ? C.dark : undefined;
  return f > 0.76 && f < 0.86 && Math.abs(u - 0.75) < 0.06 ? C.steel : undefined;
});
const fridge = cabinet(1.4, C.white, (x, u, X) => {
  if (Math.abs(u - 0.92) < 0.014 || u < 0.09) return C.whiteD;
  if (Math.abs(x - X + 0.1) < 0.02 && ((u > 0.98 && u < 1.2) || (u > 0.6 && u < 0.86))) return C.iron;
  return Math.abs(x + 0.12) < 0.05 && Math.abs(u - 1.14) < 0.05 ? C.mustard : undefined;
}, (p, L) => {
  if (L.lit) p.dot(-L.w / 2 + 0.16, -L.h / 2 + 0.72, 1.3, C.screen, 2, 2, 5);
});
const machine: Draw = (p, { w, h, lit }) => {
  const X = w / 2 - 0.08;
  const Y = h / 2 - 0.1;
  p.box(-X, X, -Y, Y, 0, 0.12, C.dark);
  p.box(-X + 0.04, X - 0.04, -Y + 0.04, Y - 0.04, 0.12, 0.86, C.machine, (s) => {
    if (s.ny < 0.7) return Math.abs(s.u - 0.5) < 0.02 ? C.machineD : undefined;
    if (s.u < 0.26) return Math.floor((s.x + s.u + 5) * 9) % 2 ? C.mustard : C.dark;
    if (Math.abs(s.x + X * 0.45) < 0.2 && s.u > 0.4 && s.u < 0.74) return Math.floor(s.u * 26) % 2 ? C.dark : C.machineD;
    return Math.hypot(s.x - X * 0.4, s.u - 0.58) < 0.13 ? (Math.hypot(s.x - X * 0.4, s.u - 0.58) > 0.1 ? C.ironD : Math.abs(s.x - X * 0.4 - (s.u - 0.58)) < 0.02 ? C.red : C.cream) : undefined;
  });
  p.cyl(-X * 0.4, 0, 0.86, 1.2, 0.17, C.iron, C.ironD, 0.17, (s) => (Math.abs(s.u - 1.08) < 0.025 ? C.ironD : undefined));
  p.cap(-X * 0.4, 0, 1.1, X * 0.6, 0, 1.1, 0.06, C.copper);
  p.cap(X * 0.6, 0, 1.1, X * 0.6, 0, 0.84, 0.06, C.copper);
  p.dot(X * 0.8, Y - 0.02, 0.76, lit ? C.screen : C.alarm, 2, 2, 6);
};
const consoleDesk: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.06;
  const Y = h / 2 - 0.12;
  p.box(-X, X, -Y, Y, 0, 0.52, C.steelBlueD, (s) => (s.ny > 0.7 && Math.floor((s.x + 5) * 3.2) !== Math.floor((s.x + 5.02) * 3.2) ? C.dark : undefined));
  p.quad([-X, Y, 0.52], [X, Y, 0.52], [X, -Y + 0.2, 0.62], [-X, -Y + 0.2, 0.62], C.steelBlue, (s) => {
    const n = hn((s.x + 10) * 8, (s.y + 10) * 8, 6);
    const fx = ((s.x + 10) * 8) % 1;
    const fy = ((s.y + 10) * 8) % 1;
    return fx > 0.25 && fx < 0.8 && fy > 0.25 && fy < 0.8 && n > 0.45 ? (n > 0.9 ? C.btnR : n > 0.8 ? C.btnG : n > 0.7 ? C.btnY : C.btnW) : undefined;
  });
  p.box(-X, X, -Y, -Y + 0.2, 0.52, 1.24, C.steelBlueD, (s) => {
    if (s.ny < 0.7 || s.u < 0.74 || s.u > 1.18) return undefined;
    const n = Math.max(1, Math.round(X * 2 / 0.62));
    const k = ((s.x + X) / (X * 2)) * n;
    const f = k - Math.floor(k);
    if (f < 0.08 || f > 0.92) return undefined;
    return Math.abs(s.u - 0.95 - Math.sin(k * 21) * 0.1) < 0.022 ? C.screen : Math.floor(s.u * 24) % 4 === 0 ? C.greenD : C.dark;
  });
  p.glow(0, -Y + 0.24, 0.96, 20, C.screen);
};

const hay: Draw = (p, { w, seed }) => {
  const one = (x: number, y: number, u: number) =>
    p.box(x - 0.4, x + 0.4, y - 0.28, y + 0.28, u, u + 0.4, C.straw, (s) => (Math.abs(Math.abs(s.x - x) - 0.2) < 0.022 ? C.leatherD : hn(s.x * 14, s.u * 50, s.y * 30) > 0.72 ? C.strawD : undefined));
  const n = Math.max(1, Math.round(w));
  for (let i = 0; i < n; i++) one(-w / 2 + 0.5 + i, 0, 0);
  if (seed > 0.4 || n > 1) one(-w / 2 + 0.5 + (n - 1) * 0.5, -0.03, 0.4);
};
const trough: Draw = (p, { w }) => {
  const X = w / 2 - 0.08;
  for (const x of [-X + 0.12, X - 0.12]) p.box(x - 0.05, x + 0.05, -0.26, 0.26, 0, 0.14, C.oakD);
  p.box(-X, X, -0.26, 0.26, 0.14, 0.18, C.oakD);
  p.box(-X, X, 0.2, 0.26, 0.14, 0.42, C.oak, oakX);
  p.box(-X, X, -0.26, -0.2, 0.14, 0.42, C.oak, oakX);
  for (const x of [-X, X - 0.05]) p.box(x, x + 0.05, -0.26, 0.26, 0.14, 0.42, C.oakD);
  p.quad([-X + 0.05, -0.2, 0.36], [X - 0.05, -0.2, 0.36], [X - 0.05, 0.2, 0.36], [-X + 0.05, 0.2, 0.36], C.waterF);
};
const cell: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.04;
  const Y = h / 2 - 0.05;
  p.box(-X + 0.1, X - 0.1, -Y + 0.05, -Y + 0.45, 0.2, 0.28, C.oakD, oakX);
  const post = (x: number, y: number) => p.cap(x, y, 0, x, y, 1.5, 0.022, C.iron);
  const nx = Math.max(4, Math.round(w * 5));
  const ny = Math.max(4, Math.round(h * 5));
  for (let i = 0; i <= nx; i++) {
    post(-X + (i * 2 * X) / nx, Y);
    post(-X + (i * 2 * X) / nx, -Y);
  }
  for (let i = 1; i < ny; i++) {
    post(-X, -Y + (i * 2 * Y) / ny);
    post(X, -Y + (i * 2 * Y) / ny);
  }
  for (const u of [0.05, 0.8, 1.5]) {
    p.box(-X, X, Y - 0.03, Y + 0.03, u, u + 0.05, C.ironD);
    p.box(-X, X, -Y - 0.03, -Y + 0.03, u, u + 0.05, C.ironD);
    p.box(-X - 0.03, -X + 0.03, -Y, Y, u, u + 0.05, C.ironD);
    p.box(X - 0.03, X + 0.03, -Y, Y, u, u + 0.05, C.ironD);
  }
  p.box(0.1, 0.26, Y + 0.02, Y + 0.06, 0.72, 0.9, C.brass);
};
const bench: Draw = (p, { w }) => {
  const X = w / 2 - 0.06;
  for (const x of [-X + 0.14, X - 0.14]) p.box(x - 0.05, x + 0.05, -0.18, 0.18, 0, 0.3, C.oakD);
  p.box(-X, X, -0.21, 0.21, 0.3, 0.37, C.oak, oakX);
};
const ship_wheel: Draw = (p) => {
  p.box(-0.18, 0.18, -0.16, 0.12, 0, 0.1, C.walD);
  p.box(-0.09, 0.09, -0.1, 0.06, 0.1, 0.72, C.wal, walU);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    p.cap(0, 0.13, 0.78, Math.cos(a) * 0.4, 0.13, 0.78 + Math.sin(a) * 0.4, 0.02, C.oakL);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const b = ((i + 1) / 16) * Math.PI * 2;
    p.cap(Math.cos(a) * 0.29, 0.13, 0.78 + Math.sin(a) * 0.29, Math.cos(b) * 0.29, 0.13, 0.78 + Math.sin(b) * 0.29, 0.032, C.oak);
  }
  p.ball(0, 0.15, 0.78, 0.07, C.gold);
};
const net: Draw = (p, { w }) => {
  const X = w / 2 - 0.12;
  for (const x of [-X, X]) p.cap(x, 0, 0, x, 0, 1.2, 0.035, C.oakD);
  p.cap(-X, 0, 1.18, X, 0, 1.18, 0.03, C.oak);
  p.quad([-X, 0.03, 0.22], [X, 0.03, 0.22], [X, 0.03, 1.18], [-X, 0.03, 1.18], C.rope, (s) => {
    if (s.u < 0.34 + 0.16 * (s.x / X) ** 2) return null;
    const a = ((s.x + s.u + 10) * 9) % 1;
    const b = ((s.x - s.u + 10) * 9) % 1;
    return a < 0.2 || b < 0.2 ? undefined : null;
  });
  for (let i = 0; i < 3; i++) p.ball(-X * 0.6 + i * X * 0.6, 0.06, 0.38, 0.05, i % 2 ? C.white : C.red);
};
const training_dummy: Draw = (p) => {
  p.cyl(0, 0, 0, 0.07, 0.24, C.oakD, C.oak);
  p.cap(0, 0, 0.07, 0, 0, 1.2, 0.04, C.oakD);
  p.cap(-0.36, 0, 0.86, 0.36, 0, 0.86, 0.045, C.oak);
  p.cap(0, 0, 0.5, 0, 0, 0.86, 0.16, C.linenD, 0.18, (s) => (s.ny > 0 && Math.hypot(s.x, s.u - 0.7) < 0.1 ? (Math.hypot(s.x, s.u - 0.7) < 0.045 ? C.red : C.white) : Math.abs(s.u - 0.52) < 0.022 ? C.leatherD : undefined));
  p.ball(0, 0, 1.18, 0.13, C.linenD, (s) => (s.u < 1.09 ? C.leatherD : undefined));
  for (const x of [-0.36, 0.36]) p.ball(x, 0, 0.86, 0.06, C.straw);
};
const candles: Draw = (p) => {
  p.disc(0, 0, 0.01, 0.2, C.cream, (s) => (hn(s.x * 12, s.y * 12) > 0.5 ? null : undefined));
  for (const [x, y, k] of [[0, -0.06, 2.4], [-0.13, 0.05, 1.4], [0.13, 0.04, 1.8], [0.02, 0.14, 0.9]]) {
    p.cap(x, y, 0, x, y, 0.11 * k, 0.042, C.cream);
    p.dot(x, y, 0.11 * k + 0.09, C.fire, 2, 3, 9);
  }
};
const banner: Draw = (p, { w, h, seed, arch }) => {
  const y = -h / 2 + 0.06;
  const X = Math.min(0.34, w / 2 - 0.1);
  const [m, d] = arch && arch !== 'human' ? [C.red, C.redD] : [[C.red, C.redD], [C.blue, C.blueD], [C.green, C.greenD]][Math.floor(seed * 3) % 3];
  p.cap(-X - 0.06, y, 1.66, X + 0.06, y, 1.66, 0.022, C.gold);
  p.quad([-X, y + 0.02, 0.55], [X, y + 0.02, 0.55], [X, y + 0.02, 1.65], [-X, y + 0.02, 1.65], m, (s) => {
    if (s.u < 0.55 + 0.22 * (1 - Math.abs(s.x) / X)) return null;
    if (X - Math.abs(s.x) < 0.045) return C.gold;
    const a = Math.abs(s.x);
    const v = s.u - 1.18;
    return a / 0.16 + Math.abs(v) / 0.24 < 1 ? (a / 0.09 + Math.abs(v) / 0.13 < 1 ? d : C.gold) : undefined;
  });
};
const rubble: Draw = (p, { w, h, seed }) => {
  const n = Math.round(9 * w * h);
  for (let i = 0; i < n; i++) {
    const x = (hn(i, 1, seed * 40) - 0.5) * (w - 0.3);
    const y = (hn(i, 2, seed * 40) - 0.5) * (h - 0.3);
    const k = 0.06 + hn(i, 3, seed * 40) * 0.13;
    if (i % 3) p.ball(x, y, k * 0.4, k, i % 2 ? C.stone : C.stoneD, (s) => (s.u < 0 ? null : undefined));
    else p.box(x - k, x + k, y - k * 0.6, y + k * 0.6, 0, k, C.brick);
  }
  p.cap(-w * 0.28, 0.1, 0.05, w * 0.2, -0.16, 0.34, 0.04, C.oakD);
};
const torch: Draw = (p) => {
  for (let i = 0; i < 3; i++) p.cap(Math.cos(i * 2.1) * 0.15, Math.sin(i * 2.1) * 0.15, 0, 0, 0, 0.36, 0.022, C.ironD);
  p.cap(0, 0, 0.3, 0, 0, 0.8, 0.035, C.oakD, 0.045);
  p.cyl(0, 0, 0.78, 0.92, 0.06, C.iron, C.ember, 0.09);
  p.glow(0, 0, 1.02, 24, C.ember);
};

// ---------------------------------------------------------------- kinds

const furnace: Draw = (p, L) => forge(p, { ...L, h: Math.min(L.h, 1) });
const MODELS: Partial<Record<FurnKind, Draw>> = {
  bed, bed_cover, bedroll, bedroll_cover, chair_back: chairBack, table, chair, shelf: shelves(1.3), shop_shelf: shelves(1.45), bookshelf, wardrobe, rug, lamp, plant, plant_pot: plant, painting, trophy, fireplace,
  home_chest: chestOf(true), chest: chestOf(false), crate, barrel, sack, keg,
  workbench, saw_table, carpenter_shop: saw_table, loom, tailor_shop, alchemy_table: alchemy_lab, alchemy_lab, stove: cook_station, cook_station, forge, furnace, anvil,
  enchant_table, enchant_circle, summon_altar, altar, jewel_bench, counter, cauldron, weapon_rack, armor_stand, map_table,
  desk: deskOf(false), school_desk: deskOf(true), blackboard, medical_bed, medicine_cabinet, locker, machine, console: consoleDesk, fridge,
  hay, trough, cell, bench, ship_wheel, net, training_dummy, candles, banner, rubble, torch,
  ...PEOPLE_MODELS,
};
/** Hang on the wall behind their tile (drawn before what stands there). */
export const HANGING = new Set<FurnKind>(['painting', 'trophy', 'banner', ...PEOPLE_HANGING]);
/** Painted on the floor. */
export const FLAT = new Set<FurnKind>(['rug', 'enchant_circle', ...PEOPLE_FLAT]);

/** Upgrade stage 0..4 of a building from its level. */
export function furnStage(type: BuildingType, lvl = 1): number {
  if (!isCraftStation(type)) return 0;
  const max = STATIONS[type].maxLevel;
  return max <= 1 ? 0 : Math.min(4, Math.floor(((Math.max(1, lvl) - 1) / (max - 1)) * 4 + 1e-6));
}

export type { FurnKind, FurnLook } from './furnKit';
const pen = new Pen(RASTER);
const cache = new Map<string, PixelSprite>();

/** The sprite of a piece; its foot point is the middle of the footprint on the floor. */
export function furnSprite(kind: FurnKind, L: FurnLook): PixelSprite {
  // Few seeds: a handful of variants per kind is enough and keeps the cache small.
  const seed = Math.floor(L.seed * 12) / 12;
  const key = `${kind}|${L.w}x${L.h}|${L.rot}|${L.stage}|${L.lit ? 1 : 0}|${seed}|${L.arch ?? ''}`;
  let sp = cache.get(key);
  if (!sp) {
    const span = Math.ceil((L.w + L.h) * 27) + 44;
    const deep = Math.ceil((L.w + L.h) * 14) + 24;
    const tall = 112;
    RASTER.begin(span, deep + tall, span >> 1, tall + (deep >> 1), Math.PI / 4, PROP_K, 0);
    pen.rot = L.rot & 3;
    pen.swap = archSwap(L.arch);
    (MODELS[kind] ?? crate)(pen, { ...L, seed });
    sp = RASTER.finish(0, 1.6);
    cache.set(key, sp);
  }
  return sp;
}

const LOOK: FurnLook = { w: 1, h: 1, rot: 0, stage: 0, lit: false, seed: 0 };
/** Sprite of a player's building in a room. Small survival gear keeps its state-dependent look (art/props.ts). */
export function buildingFurnSprite(b: BuildingState, seed: number, last: PixelSprite | null): PixelSprite {
  if (!MODELS[b.type] && isPixelProp(b.type)) {
    const sp = structureSprite(b.type, propLook(b), last);
    if (sp) return sp;
  }
  const [w, h] = furnitureSize(b.type, 0);
  LOOK.w = w;
  LOOK.h = h;
  LOOK.rot = b.rot ?? 0;
  LOOK.stage = furnStage(b.type, b.lvl);
  LOOK.lit = b.type === 'fridge' ? (b.proc?.pw ?? 0) > 0 : true;
  LOOK.seed = b.type === 'home_chest' || isCraftStation(b.type) ? 0 : seed;
  return furnSprite(b.type, LOOK);
}
/** The same for a type alone (placement ghost, panel pictures). */
export function typeFurnSprite(type: BuildingType, rot = 0, lvl = 1): PixelSprite {
  if (!MODELS[type] && isPixelProp(type)) {
    const sp = structureIdle(type, lvl);
    if (sp) return sp;
  }
  const [w, h] = furnitureSize(type, 0);
  return furnSprite(type, { w, h, rot, stage: furnStage(type, lvl), lit: true, seed: 0 });
}
const urls = new Map<string, string>();
/** Picture of an indoor building for the build menu. */
export function furnIconUrl(type: BuildingType, lvl = 1): string {
  const key = `${type}|${furnStage(type, lvl)}`;
  let u = urls.get(key);
  if (!u) urls.set(key, (u = typeFurnSprite(type, 0, lvl).c.toDataURL()));
  return u;
}

// ---------------------------------------------------------------- live effects and light

/** A live effect at a local point of a piece (tiles; u in model units like the models). */
export interface FurnFx {
  k: 'fire' | 'steam' | 'motes' | 'sparks' | 'flame';
  x: number;
  y: number;
  u: number;
  size: number;
  rgb: string;
}
export interface FurnLight {
  /** Radius in tiles. */
  r: number;
  /** null = warm fire light. */
  rgb: [number, number, number] | null;
}
const warm = (r: number): FurnLight => ({ r, rgb: null });
const LIGHTS: Partial<Record<FurnKind, FurnLight>> = {
  lamp: warm(4.2), fireplace: warm(4.6), forge: warm(4), furnace: warm(3.4), stove: warm(2.6), cook_station: warm(2.6), candles: warm(2.6), altar: warm(2.4), torch: warm(3.6), map_table: warm(1.6),
  desk: warm(2), cauldron: { r: 1.8, rgb: [120, 230, 90] }, alchemy_table: { r: 2, rgb: [130, 230, 120] }, alchemy_lab: { r: 2, rgb: [130, 230, 120] },
  enchant_table: { r: 3, rgb: [130, 130, 255] }, enchant_circle: { r: 2.6, rgb: [90, 200, 255] }, summon_altar: { r: 3, rgb: [190, 100, 255] }, jewel_bench: { r: 2, rgb: [130, 220, 255] },
  console: { r: 2, rgb: [90, 240, 170] },
};
export function furnLight(kind: FurnKind, arch?: ArchStyle): FurnLight | null {
  const r = PEOPLE_LIGHTS[kind];
  return r ? { r, rgb: archFire(arch).light } : (LIGHTS[kind] ?? null);
}
const fx = (k: FurnFx['k'], x: number, y: number, u: number, size: number, rgb = ''): FurnFx => ({ k, x, y, u, size, rgb });
/** Live effects of a piece of this unrotated size. */
export function furnitureFx(kind: FurnKind, w: number, h: number, arch?: ArchStyle): readonly FurnFx[] {
  const own = PEOPLE_FX[kind];
  if (own) return own(w, h, arch);
  switch (kind) {
    case 'fireplace':
      return [fx('fire', -0.12, h / 2 - 0.42, 0.14, 0.4), fx('fire', 0.14, h / 2 - 0.4, 0.14, 0.32)];
    case 'forge':
    case 'furnace': {
      const cx = w > 1.5 ? -w / 2 + 0.56 : 0;
      return [fx('sparks', cx, -h / 2 + 0.5, 0.7, 1)];
    }
    case 'stove':
    case 'cook_station':
      return [fx('steam', -w / 4 + 0.03, 0.1, 0.95, 1)];
    case 'alchemy_table':
    case 'alchemy_lab':
      return [fx('motes', -0.3, 0.06, 1.0, 0.1, '150,240,110')];
    case 'cauldron':
      return [fx('motes', 0, 0, 0.55, 0.2, '150,240,110'), fx('steam', 0, 0, 0.6, 1)];
    case 'enchant_table':
      return [fx('motes', 0, 0, 0.6, 0.4, '160,170,255')];
    case 'enchant_circle':
      return [fx('motes', 0, 0, 0.05, Math.min(w, h) * 0.36, '120,225,255')];
    case 'summon_altar':
      return [fx('motes', 0, 0, 0.15, 0.6, '205,140,255')];
    case 'torch':
      return [fx('flame', 0, 0, 0.94, 0.26)];
  }
  return NO_FX;
}
const NO_FX: readonly FurnFx[] = [];

/** Local offset (x, y) of a piece turned by rot → world offset. */
export function turn(rot: number, x: number, y: number): [number, number] {
  return rot === 0 ? [x, y] : rot === 1 ? [-y, x] : rot === 2 ? [-x, -y] : [y, -x];
}

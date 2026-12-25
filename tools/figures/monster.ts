/**
 * Runs inside headless Chrome (monster.mjs). Turns one solid 3D model without a skeleton into a monster of the game:
 * joints are given by hand (models/<name>.json), every point is bound to the bones it can reach through the inside of the
 * body (so a hand beside a thigh does not move with the leg), and the poses of the game are struck and photographed.
 *
 * Model axes: y up, feet at 0, the monster looks along +z, its right side is −x.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

type V3 = THREE.Vector3;
type N3 = [number, number, number];
const V = (x = 0, y = 0, z = 0): V3 => new THREE.Vector3(x, y, z);
const CAM = Math.PI / 6;
const FINE = 4;

const BONES = ['hips', 'spine', 'chest', 'head', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'legR', 'shinR', 'footR', 'legL', 'shinL', 'footL'] as const;
type Bone = (typeof BONES)[number];
const PARENT: Record<Bone, Bone | null> = { hips: null, spine: 'hips', chest: 'spine', head: 'chest', armR: 'chest', foreR: 'armR', handR: 'foreR', armL: 'chest', foreL: 'armL', handL: 'foreL', legR: 'hips', shinR: 'legR', footR: 'shinR', legL: 'hips', shinL: 'legL', footL: 'shinL' };

export interface MonsterConfig {
  /** Height in tiles. */
  height: number;
  /** Bone → where it starts, where it ends, how thick the body is around it. */
  bones: Record<Bone, [from: N3, to: N3, radius: number]>;
  /** Pitch that lays each foot flat on the ground. */
  sole: { R: number; L: number };
  eyes: N3[];
  light?: number;
}
export type MonsterAnim = 'idle' | 'move' | 'wind' | 'hurt' | 'death';
const FRAMES: Record<MonsterAnim, number> = { idle: 4, move: 8, wind: 3, hurt: 1, death: 6 };

let cfg: MonsterConfig;
let gl: THREE.WebGLRenderer;
const scene = new THREE.Scene();
const turn = new THREE.Group();
scene.add(turn);
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 40);
const bones = {} as Record<Bone, THREE.Bone>;
const from = {} as Record<Bone, V3>;
const to = {} as Record<Bone, V3>;
let S = 1;
let fall = 0;
let mesh: THREE.SkinnedMesh;

export async function load(url: string, c: MonsterConfig): Promise<string> {
  cfg = c;
  gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  gl.setClearColor(0, 0);
  const g = await new GLTFLoader().loadAsync(url);
  g.scene.updateMatrixWorld(true);
  let src!: THREE.Mesh;
  g.scene.traverse((o) => ((o as THREE.Mesh).isMesh ? (src = o as THREE.Mesh) : 0));
  const box = new THREE.Box3().setFromObject(g.scene);
  const mid = box.getCenter(V());
  // plain numbers instead of the packed ones of the file
  const p0 = src.geometry.attributes.position!;
  const n0 = src.geometry.attributes.normal!;
  const n = p0.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const v = V();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p0, i).applyMatrix4(src.matrixWorld);
    pos.set([v.x - mid.x, v.y - box.min.y, v.z - mid.z], i * 3);
    v.fromBufferAttribute(n0, i).transformDirection(src.matrixWorld);
    nor.set([v.x, v.y, v.z], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', src.geometry.attributes.uv!);
  geo.setIndex(src.geometry.index);
  for (const b of BONES) (from[b] = V(...cfg.bones[b][0])), (to[b] = V(...cfg.bones[b][1])), (bones[b] = new THREE.Bone());
  for (const b of BONES) {
    const p = PARENT[b];
    bones[b].position.copy(from[b]);
    if (p) bones[p].add(bones[b].translateX(-from[p].x).translateY(-from[p].y).translateZ(-from[p].z));
  }
  const info = bind(geo, pos, [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z]);
  const m = src.material as THREE.MeshStandardMaterial;
  // no surroundings to mirror: metal would be black
  m.metalness = 0;
  m.metalnessMap = null;
  m.roughness = 1;
  m.roughnessMap = null;
  mesh = new THREE.SkinnedMesh(geo, m);
  mesh.frustumCulled = false;
  mesh.add(bones.hips);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(BONES.map((b) => bones[b])));
  S = cfg.height / (box.max.y - box.min.y);
  mesh.scale.setScalar(S);
  turn.add(mesh);
  const k = cfg.light ?? 1;
  // light from the upper left of the screen, like the rest of the world
  const key = new THREE.DirectionalLight(0xffffff, 5 * k);
  key.position.set(-1.2, 2.2, 1.6);
  scene.add(key, new THREE.AmbientLight(0xdfe6ff, 1.5 * k));
  return info;
}

/** Binds the points to the bones by the way through the solid body. */
function bind(geo: THREE.BufferGeometry, pos: Float32Array, size: N3): string {
  const h = 0.014;
  const [nx, ny, nz] = size.map((s) => Math.ceil(s / h) + 12) as N3;
  const N = nx * ny * nz;
  const cell = (x: number, y: number, z: number): number => (Math.floor((x + size[0] / 2) / h) + 6) + nx * ((Math.floor(y / h) + 6) + ny * (Math.floor((z + size[2] / 2) / h) + 6));
  const kind = new Uint8Array(N); // 1 surface, 2 outside
  const ix = geo.index!;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) kind[cell(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!)] = 1;
  for (let t = 0; t < ix.count; t += 3) {
    const a = ix.getX(t) * 3, b = ix.getX(t + 1) * 3, c = ix.getX(t + 2) * 3;
    for (const [u, w] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5]] as const) {
      const q = 1 - u - w;
      kind[cell(pos[a]! * q + pos[b]! * u + pos[c]! * w, pos[a + 1]! * q + pos[b + 1]! * u + pos[c + 1]! * w, pos[a + 2]! * q + pos[b + 2]! * u + pos[c + 2]! * w)] = 1;
    }
  }
  const six = [1, -1, nx, -nx, nx * ny, -nx * ny];
  // such models have cracks: the outside is flooded around a thicker surface, then brought back to the real one
  const all26: number[] = [];
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y || z) all26.push(x + nx * (y + ny * z));
  const GROW = 2;
  const wall = kind.slice();
  for (let g = 0; g < GROW; g++) {
    const prev = wall.slice();
    for (let c = 0; c < N; c++) if (prev[c]) for (const d of all26) if (c + d >= 0 && c + d < N) wall[c + d] = 1;
  }
  const st = [0];
  kind[0] = 2;
  const out: number[] = [0];
  while (st.length) {
    const c = st.pop()!;
    for (const d of six) {
      const q = c + d;
      if (q >= 0 && q < N && !wall[q] && !kind[q]) (kind[q] = 2), st.push(q), out.push(q);
    }
  }
  let rim = out;
  for (let g = 0; g < GROW; g++) {
    const next: number[] = [];
    for (const c of rim) for (const d of all26) if (c + d >= 0 && c + d < N && !kind[c + d]) (kind[c + d] = 2), next.push(c + d);
    rim = next;
  }
  // the solid cells, numbered
  const num = new Int32Array(N).fill(-1);
  const list: number[] = [];
  for (let c = 0; c < N; c++) if (kind[c] !== 2) (num[c] = list.length), list.push(c);
  const M = list.length;
  const near: [number, number][] = [];
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y || z) near.push([x + nx * (y + ny * z), Math.hypot(x, y, z) * h]);
  const empty: string[] = [];
  const W = BONES.map((b) => {
    const D = new Float32Array(M).fill(1e9);
    // buckets instead of a heap: distances are short
    const B: number[][] = [];
    const put = (k: number, d: number): void => {
      if (d < D[k]! - 1e-6) (D[k] = d), (B[Math.round(d / h * 2)] ??= []).push(k);
    };
    const p = V();
    let seeds = 0;
    for (let i = 0; i <= 40; i++) {
      p.lerpVectors(from[b], to[b], i / 40);
      const k = num[cell(p.x, p.y, p.z)]!;
      if (k >= 0) put(k, 0), seeds++;
    }
    if (seeds < 30) empty.push(`${b} ${seeds}/41`);
    for (let i = 0; i < B.length; i++)
      for (let j = 0; j < (B[i]?.length ?? 0); j++) {
        const k = B[i]![j]!;
        const d = D[k]!;
        if (Math.round(d / h * 2) !== i) continue;
        for (const [o, l] of near) {
          const q = num[list[k]! + o];
          if (q !== undefined && q >= 0) put(q, d + l);
        }
      }
    const r = cfg.bones[b][2];
    return D.map((d) => (d > 1e8 ? 0 : 1 / Math.pow(d / r + 0.15, 5)));
  });
  for (let k = 0; k < M; k++) {
    let s = 0;
    for (const w of W) s += w[k]!;
    if (s) for (const w of W) w[k]! /= s;
  }
  // soften the borders
  for (let pass = 0; pass < 5; pass++)
    for (let b = 0; b < W.length; b++) {
      const a = W[b]!;
      W[b] = a.map((x, k) => {
        let s = x * 2, c = 2;
        for (const d of six) {
          const q = num[list[k]! + d];
          if (q !== undefined && q >= 0) (s += a[q]!), c++;
        }
        return s / c;
      });
    }
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  let lost = 0;
  for (let i = 0; i < n; i++) {
    const k = num[cell(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!)]!;
    const best = W.map((w, b) => [w[k]!, b] as const).sort((a, b) => b[0] - a[0]).slice(0, 4);
    const s = best.reduce((x, y) => x + y[0], 0);
    if (!s) lost++;
    best.forEach(([w, b], j) => ((si[i * 4 + j] = b), (sw[i * 4 + j] = s ? w / s : j ? 0 : 1)));
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return `${n} points, ${M} solid cells, ${lost} points without a bone; bones partly outside the body: ${empty.join(', ') || 'none'}`;
}

// ---------------------------------------------------------------- poses

const q1 = new THREE.Quaternion();
function setWorld(b: Bone, q: THREE.Quaternion): void {
  const p = PARENT[b];
  const o = bones[b];
  if (p) o.quaternion.copy(world(p, q1).invert().multiply(q));
  else o.quaternion.copy(q);
}
/** Rotation of a bone in the space of the model (all are upright at rest). */
function world(b: Bone, out = new THREE.Quaternion()): THREE.Quaternion {
  out.identity();
  for (let x: Bone | null = b; x; x = PARENT[x]) out.premultiply(bones[x].quaternion);
  return out;
}
function at(b: Bone): V3 {
  const chain: Bone[] = [];
  for (let x: Bone | null = b; x; x = PARENT[x]) chain.unshift(x);
  const p = V();
  const q = new THREE.Quaternion();
  for (const x of chain) {
    p.add(bones[x].position.clone().applyQuaternion(q));
    q.multiply(bones[x].quaternion);
  }
  return p;
}
function basis(x: V3, y: V3): THREE.Matrix4 {
  const e1 = x.clone().normalize();
  const e2 = y.clone().addScaledVector(e1, -y.dot(e1)).normalize();
  return new THREE.Matrix4().makeBasis(e1, e2, e1.clone().cross(e2));
}
const frameTo = (a: V3, a2: V3, b: V3, b2: V3): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(basis(b, b2).multiply(basis(a, a2).transpose()));

/** Bends a limb so that its end is at target; pole: where knee or elbow points. */
function limb(b1: Bone, b2: Bone, end: Bone, target: V3, pole: V3): void {
  const a = at(b1);
  const l1 = from[b1].distanceTo(from[b2]);
  const l2 = from[b2].distanceTo(from[end]);
  const d = target.clone().sub(a);
  const L = Math.min(d.length(), (l1 + l2) * 0.995);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  const m = a.clone().addScaledVector(d, x).addScaledVector(p, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
  const e = a.clone().addScaledVector(d, L);
  // which way the joint bends in the model as it was made
  const r1 = from[b2].clone().sub(from[b1]);
  const r2 = from[end].clone().sub(from[b2]);
  const bend = from[b2].clone().sub(from[b1].clone().add(from[end]).multiplyScalar(0.5));
  setWorld(b1, frameTo(r1, bend, m.clone().sub(a), p));
  setWorld(b2, frameTo(r2, bend, e.clone().sub(m), p));
}
const turnBy = (x: number, y = 0, z = 0): THREE.Quaternion => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A heavy shamble: one leg steps, the other is dragged after it; the claws hang low until they strike. */
export function pose(anim: MonsterAnim, frame: number): void {
  const n = FRAMES[anim];
  const cyc = anim === 'idle' || anim === 'move';
  const e = cyc ? frame / n : n > 1 ? frame / (n - 1) : 0;
  const ph = e * Math.PI * 2;
  for (const b of BONES) bones[b].quaternion.identity();
  // stands a little taller than the long step the model was made in
  const hips = from.hips.clone().add(V(0, 0.075, 0.03));
  const ankle = Math.min(from.footL.y, 0.15);
  const footR = V(-0.2, ankle, 0.0);
  const footL = V(0.2, ankle, 0.2);
  let pitchR = 0;
  let pitchL = 0;
  // hand targets: moved from where the model holds them
  const hR = V();
  const hL = V();
  let bow = 0, twist = 0, roll = 0, head = 0, headY = 0;
  fall = 0;
  if (anim === 'idle') {
    const s = Math.sin(ph);
    hips.y += -0.03 + 0.012 * s;
    bow = 0.03 * s;
    roll = 0.03 * Math.cos(ph);
    head = -0.05 * s;
    headY = 0.1 * Math.cos(ph);
    hR.set(0, 0.02 * s, 0.03 * s);
    hL.set(0, 0.025 * s, -0.03 * s);
  } else if (anim === 'move') {
    const foot = (f: V3, p: number, lift: number, reach: number): number => {
      // half of the cycle on the ground moving back, the other half forward through the air
      const t = (((p / (Math.PI * 2)) % 1) + 1) % 1;
      if (t < 0.55) {
        const u = t / 0.55;
        f.z = 0.08 + reach * (1 - 2 * u);
        const heel = Math.max(0, u - 0.6) / 0.4;
        f.y = ankle + heel * 0.1;
        return heel * 0.55;
      }
      const u = (t - 0.55) / 0.45;
      f.z = 0.08 + reach * (2 * smooth(u) - 1);
      f.y = ankle + Math.sin(u * Math.PI) * lift + (1 - u) * 0.1;
      return mix(0.55, -0.15, u);
    };
    pitchL = foot(footL, ph, 0.16, 0.42);
    pitchR = foot(footR, ph + Math.PI, 0.05, 0.36);
    const s = Math.cos(ph);
    hips.y += -0.045 + 0.03 * Math.cos(ph * 2 + 2.6);
    hips.x += 0.04 * Math.sin(ph + 0.4);
    roll = -0.07 * Math.sin(ph + 0.4);
    twist = -0.16 * s;
    bow = 0.05 + 0.04 * Math.sin(ph * 2);
    head = -0.06 * Math.sin(ph * 2);
    headY = 0.12 * s;
    hR.set(0, 0.03 + 0.03 * s, 0.16 * s);
    hL.set(0, 0.03 - 0.03 * s, -0.16 * s);
  } else if (anim === 'wind') {
    const k = mix(0.45, 1, e);
    hips.y -= 0.05 * k;
    hips.z -= 0.05 * k;
    bow = -0.3 * k;
    twist = -0.45 * k;
    head = 0.12 * k;
    headY = 0.35 * k;
    hR.set(-0.3 * k, 1.28 * k, -0.02 * k);
    hL.set(0.1 * k, 0.3 * k, 0.28 * k);
    footL.z = 0.2 + 0.08 * k;
    footR.z = -0.12 * k;
    pitchR = 0.2 * k;
  } else if (anim === 'hurt') {
    hips.z -= 0.08;
    hips.y -= 0.06;
    bow = -0.32;
    twist = 0.25;
    head = -0.25;
    roll = 0.08;
    hR.set(-0.1, 0.2, 0.12);
    hL.set(0.12, 0.25, 0.1);
    footR.z = -0.2;
    pitchR = 0.3;
  } else {
    const k = smooth(Math.min(1, e * 1.3));
    fall = k * (Math.PI / 2) * 0.96;
    // knees give way, then the back lies flat
    const give = Math.sin(Math.min(1, e * 1.4) * Math.PI);
    hips.y -= 0.16 * give;
    bow = -0.62 * k;
    head = 0.15 * k;
    headY = 0.5 * k;
    hR.set(-0.28 * k, 0.55 * k, -0.35 * k);
    hL.set(0.25 * k, 0.4 * k, -0.35 * k);
    footR.set(-0.24, ankle, 0.12 * give);
    footL.set(0.26, ankle + 0.12 * k, 0.2 * (1 - k) + 0.12 * k);
    pitchR = pitchL = 0.5 * k;
  }
  bones.hips.position.copy(hips);
  bones.hips.quaternion.copy(turnBy(bow * 0.3, twist * 0.25, roll * 0.5));
  bones.spine.quaternion.copy(turnBy(bow * 0.4, twist * 0.35, roll * 0.3));
  bones.chest.quaternion.copy(turnBy(bow * 0.3, twist * 0.4, roll * 0.2));
  bones.head.quaternion.copy(turnBy(head - bow * 0.5, headY - twist * 0.6, -roll * 0.6));
  for (const [s, h] of [['R', hR], ['L', hL]] as const) {
    const [a, f, w] = [`arm${s}`, `fore${s}`, `hand${s}`] as [Bone, Bone, Bone];
    const chest = world('chest');
    // hangs from the shoulder as in the model, half following the chest
    const off = from[w].clone().sub(from[a]).applyQuaternion(chest.clone().slerp(new THREE.Quaternion(), 0.5)).add(h);
    const pole = from[f].clone().sub(from[a].clone().add(from[w]).multiplyScalar(0.5)).normalize().applyQuaternion(chest);
    // a raised arm has its elbow outside
    pole.add(V(s === 'R' ? -1 : 1, 0, -0.3).multiplyScalar(Math.min(1, Math.max(0, h.y) * 1.2)));
    limb(a, f, w, at(a).add(off), pole);
    if (anim === 'wind') bones[w].quaternion.copy(turnBy(-0.5 * e, 0, 0));
  }
  limb('legR', 'shinR', 'footR', footR, V(-0.18, 0, 1));
  limb('legL', 'shinL', 'footL', footL, V(0.18, 0, 1));
  setWorld('footR', turnBy(cfg.sole.R + pitchR, -0.12, 0));
  setWorld('footL', turnBy(cfg.sole.L + pitchL, 0.12, 0));
}

// ---------------------------------------------------------------- pictures

function aim(dir: number, w: number, h: number, ax: number, ay: number, ppu: number): void {
  // direction 0 looks to the right of the screen, 2 toward the viewer
  turn.quaternion.copy(turnBy(0, Math.PI / 2 - (dir * Math.PI) / 4)).multiply(turnBy(-fall));
  // a lying body rests on its back, not on its middle
  turn.position.set(0, 0.13 * Math.sin(fall), 0);
  turn.updateMatrixWorld(true);
  cam.left = -ax / ppu;
  cam.right = (w - ax) / ppu;
  cam.top = ay / ppu;
  cam.bottom = -(h - ay) / ppu;
  cam.position.set(0, Math.sin(CAM) * 10, Math.cos(CAM) * 10);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
}
const sizeOf = (ppu: number): N3 & { 3?: number } => [Math.ceil(ppu * 3), Math.ceil(ppu * 2.8), Math.round(ppu * 1.7)] as N3;
function frameOf(dir: number, ppu: number): { x: CanvasRenderingContext2D; ax: number; ay: number } {
  const [W, H, ay] = sizeOf(ppu);
  const ax = W / 2;
  gl.setPixelRatio(1);
  gl.setSize(W * FINE, H * FINE, false);
  aim(dir, W, H, ax, ay, ppu);
  gl.render(scene, cam);
  // halving twice keeps every fine pixel
  let src: CanvasImageSource = gl.domElement;
  let x!: CanvasRenderingContext2D;
  for (let k = FINE / 2; k >= 1; k /= 2) {
    const c = document.createElement('canvas');
    c.width = W * k;
    c.height = H * k;
    x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(src, 0, 0, c.width, c.height);
    src = c;
  }
  return { x, ax, ay };
}
/** Screen place of a model point bound to a bone, from the foot point (px), and whether the monster looks away. */
function spot(p: V3, b: Bone, ppu: number): [number, number] {
  const w = p.clone().sub(from[b]).applyQuaternion(world(b)).add(at(b)).multiplyScalar(S).applyMatrix4(turn.matrixWorld).project(cam);
  const [W, H, ay] = sizeOf(ppu);
  return [Math.round(((w.x + 1) / 2) * W - W / 2), Math.round(((1 - w.y) / 2) * H - ay)];
}

/** A contact sheet for looking at the poses. */
export function look(list: [MonsterAnim, number, number][], ppu: number, cols: number): { url: string } {
  const [W0, H0, foot] = sizeOf(ppu);
  // only the middle of the picture, where the monster is
  const W = Math.round(W0 * 0.56);
  const H = Math.round(H0 * 0.66);
  const c = document.createElement('canvas');
  c.width = W * cols;
  c.height = H * Math.ceil(list.length / cols);
  const g = c.getContext('2d')!;
  g.fillStyle = '#6f8a5c';
  g.fillRect(0, 0, c.width, c.height);
  list.forEach(([a, f, d], i) => {
    pose(a, f);
    g.drawImage(frameOf(d, ppu).x.canvas, (W0 - W) / 2, foot - H * 0.76, W, H, (i % cols) * W, Math.floor(i / cols) * H, W, H);
  });
  return { url: c.toDataURL('image/png') };
}

export interface MonsterSheet {
  v: 1;
  ppu: number;
  /** animation → 8 directions × frames: x, y, w, h, foot x, foot y, head x, y, striking hand x, y, then the visible eyes. */
  cells: Record<string, number[][]>;
}
/** Every frame of every direction on one sheet. */
export function bake(ppu: number): { url: string; sheet: MonsterSheet } {
  const [W, H] = sizeOf(ppu);
  const all: { a: string; i: number; c: HTMLCanvasElement; w: number; h: number; n: number[] }[] = [];
  for (const a of Object.keys(FRAMES) as MonsterAnim[])
    for (let f = 0; f < FRAMES[a]; f++) {
      pose(a, f);
      for (let dir = 0; dir < 8; dir++) {
        const { x, ax, ay } = frameOf(dir, ppu);
        const im = x.getImageData(0, 0, W, H).data;
        let x0 = W, y0 = H, x1 = 0, y1 = 0;
        for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) if (im[(y * W + i) * 4 + 3]! > 8) (x0 = Math.min(x0, i)), (x1 = Math.max(x1, i)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
        const w = x1 - x0 + 1, h = y1 - y0 + 1;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.drawImage(x.canvas, -x0, -y0);
        const ox = ax - x0, oy = ay - y0;
        const put = (p: V3, b: Bone): number[] => {
          const q = spot(p, b, ppu);
          return [q[0] + ox, q[1] + oy];
        };
        // eyes glow only where the face can be seen
        const look = V(0, 0, 1).applyQuaternion(world('head')).applyQuaternion(turn.quaternion);
        const side = look.x;
        const eyes = look.z < -0.15 ? [] : cfg.eyes.filter((e) => Math.abs(side) < 0.85 || Math.sign(e[0] - from.head.x) !== Math.sign(side) || look.z > 0.4);
        all.push({ a, i: dir * FRAMES[a] + f, c, w, h, n: [ox, oy, ...put(to.head, 'head'), ...put(to.handR, 'handR'), ...eyes.flatMap((e) => put(V(...e), 'head'))] });
      }
    }
  const area = all.reduce((s, c) => s + (c.w + 1) * (c.h + 1), 0);
  const width = Math.ceil(Math.sqrt(area) * 1.05) + 40;
  const cells: Record<string, number[][]> = {};
  let x = 0, y = 0, row = 0;
  const places: [HTMLCanvasElement, number, number][] = [];
  for (const c of [...all].sort((p, q) => q.h - p.h)) {
    if (x + c.w > width) (x = 0), (y += row + 1), (row = 0);
    places.push([c.c, x, y]);
    (cells[c.a] ??= [])[c.i] = [x, y, c.w, c.h, ...c.n];
    x += c.w + 1;
    row = Math.max(row, c.h);
  }
  const s = document.createElement('canvas');
  s.width = width;
  s.height = y + row;
  const g = s.getContext('2d')!;
  for (const [c, px, py] of places) g.drawImage(c, px, py);
  return { url: s.toDataURL('image/png'), sheet: { v: 1, ppu, cells } };
}
Object.assign(window, { rig: { load, look, bake, pose, at, mesh: () => mesh, BONES } });

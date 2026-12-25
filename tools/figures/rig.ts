/**
 * Runs inside headless Chrome (render.mjs). Loads a model, moves its skeleton onto the game's own poses (poseOf in
 * client/src/game/art/human.ts, so a 3D figure strikes, runs and sits exactly in time with the drawn ones) and renders
 * one frame from one of the eight directions.
 *
 * Model axes: three.js, y up, the figure looks along +z, its right side is −x.
 * Pose axes (game): f forward, r right, u up; so world = (−r, u, f).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { HUMAN_FRAMES, poseOf, type HumanAnim, type HumanPose, type HumanSpec, type WeaponKind } from '../../client/src/game/art/human';

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0): V3 => new THREE.Vector3(x, y, z);
/** The drawn figure's skeleton (human.ts), which the poses were written for. */
const SHOULDER_U = 0.725;
const SHOULDER_R = 0.13;
const ARM = 0.33;
const HIP_U = 0.41;
const LEG = 0.36;
const ANKLE = 0.05;
const SWINGS = new Set<HumanAnim>(['attack', 'back', 'sweep', 'chop', 'thrust', 'reach', 'dodge']);

export interface FigureConfig {
  /** Height of the figure in tiles (the drawn human is 1.06). */
  height: number;
  /** Head size factor: a natural head is only a few pixels at game size. */
  head: number;
  /** Hand and foot size factor. */
  hands: number;
  /** Widest colour groups: material name (substring) → group of the colour mask. */
  mask: Record<string, number>;
  /** Layers: name → material names (substring) that belong to it. The first layer also gets everything not listed. */
  layers: Record<string, string[]>;
  /** An extra model (another hairdo or outfit on the same body): materials that belong to no layer are left out. */
  extra?: boolean;
}

/** Height of the whole figure ÷ height of the head joint, for a head of natural size. */
const HEAD_TOP = 1.17;
const CAM = Math.PI / 6;
let vrm: VRM;
let cfg: FigureConfig;
let S = 1;
const scene = new THREE.Scene();
const turn = new THREE.Group();
scene.add(turn);
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 40);
let gl: THREE.WebGLRenderer;
const rest: Record<string, { pos: V3 }> = {};
/** −1 for VRM 0.x models: their skeleton looks the other way inside the turned scene. */
let flip = 1;
/** Local rotation of a bone, for a figure that looks along +z. */
const rot = (n: string, x: number, y: number, z: number): void => {
  bone(n)?.rotation.set(flip * x, y, flip * z);
};
const bone = (n: string): THREE.Object3D | null => vrm.humanoid.getNormalizedBoneNode(n as never);

export async function load(url: string, c: FigureConfig): Promise<string[]> {
  cfg = c;
  gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
  gl.setClearColor(0, 0);
  document.body.append(gl.domElement);
  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const g = await loader.loadAsync(url);
  vrm = g.userData.vrm as VRM;
  if (!vrm) throw new Error('not a VRM: export the model as .vrm (VRoid Studio, or the VRM add-on of Blender)');
  VRMUtils.rotateVRM0(vrm);
  flip = vrm.meta.metaVersion === '0' ? -1 : 1;
  turn.add(vrm.scene);
  vrm.scene.traverse((o) => (o.frustumCulled = false));
  // light from the upper left of the screen, like the rest of the world
  const key = new THREE.DirectionalLight(0xffffff, Math.PI * 0.86);
  key.position.set(-1.2, 2.2, 1.6);
  scene.add(key, new THREE.AmbientLight(0xfff2e6, 0.25));
  vrm.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(vrm.scene);
  // measured at the head joint: a high hairdo or a hat must not shrink the body
  S = cfg.height / ((bone('head')!.getWorldPosition(V()).y - box.min.y) * HEAD_TOP);
  // sizes go on the model's own bones: the library copies only rotations from the normalized ones
  vrm.humanoid.getRawBoneNode('head')!.scale.setScalar(cfg.head);
  for (const n of ['leftHand', 'rightHand'] as const) vrm.humanoid.getRawBoneNode(n)!.scale.setScalar(cfg.hands);
  vrm.scene.updateMatrixWorld(true);
  for (const n of ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', ...['left', 'right'].flatMap((s) => ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((b) => s + b))]) {
    const b = bone(n);
    if (b) rest[n] = { pos: b.getWorldPosition(V()) };
  }
  const mats = new Set<string>();
  vrm.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) mats.add(x.name);
  });
  return [...mats];
}

const q1 = new THREE.Quaternion();
/** Turns a bone so that its model-space rotation becomes q. */
function setWorld(b: THREE.Object3D, q: THREE.Quaternion): void {
  b.parent!.getWorldQuaternion(q1);
  turn.getWorldQuaternion(q2);
  b.quaternion.copy(q1.invert().multiply(q2).multiply(q));
  if (flip < 0) b.quaternion.multiply(BACK);
  b.updateMatrixWorld(true);
}
const q2 = new THREE.Quaternion();
const BACK = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI);
/** Rotation taking axis a (and the side axis a2, as far as possible) to b (b2). */
function frameTo(a: V3, a2: V3, b: V3, b2: V3): THREE.Quaternion {
  const basis = (x: V3, y: V3): THREE.Matrix4 => {
    const e1 = x.clone().normalize();
    const e2 = y.clone().addScaledVector(e1, -y.dot(e1));
    if (e2.lengthSq() < 1e-6) e2.set(e1.y, e1.z, e1.x).addScaledVector(e1, -(e1.y * e1.x + e1.z * e1.y + e1.x * e1.z));
    e2.normalize();
    return new THREE.Matrix4().makeBasis(e1, e2, e1.clone().cross(e2));
  };
  return new THREE.Quaternion().setFromRotationMatrix(basis(b, b2).multiply(basis(a, a2).transpose()));
}
/** Middle joint of a two-bone limb. */
function middle(a: V3, t: V3, l1: number, l2: number, pole: V3): [V3, V3] {
  const d = t.clone().sub(a);
  const L = Math.min(d.length(), (l1 + l2) * 0.998);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return [a.clone().addScaledVector(d, x).addScaledVector(p, h), a.clone().addScaledVector(d, L)];
}
const at = (b: THREE.Object3D): V3 => turn.worldToLocal(b.getWorldPosition(V()));

function limb(side: 'left' | 'right', kind: 'arm' | 'leg', target: V3, pole: V3): void {
  const [n1, n2, n3] = kind === 'arm' ? [side + 'UpperArm', side + 'LowerArm', side + 'Hand'] : [side + 'UpperLeg', side + 'LowerLeg', side + 'Foot'];
  const b1 = bone(n1!)!;
  const b2 = bone(n2!)!;
  const r1 = rest[n1!]!.pos;
  const r2 = rest[n2!]!.pos;
  const r3 = rest[n3!]!.pos;
  const a = at(b1);
  const [m, e] = middle(a, target, r1.distanceTo(r2), r2.distanceTo(r3), pole);
  // rest: elbows point back, knees forward
  const side0 = kind === 'arm' ? V(0, 0, -1) : V(0, 0, 1);
  const out = m.clone().sub(a.clone().add(e).multiplyScalar(0.5));
  if (out.lengthSq() < 1e-7) out.copy(pole);
  setWorld(b1, frameTo(r2.clone().sub(r1), side0, m.clone().sub(a), out));
  setWorld(b2, frameTo(r3.clone().sub(r2), side0, e.clone().sub(m), out));
}

function curl(side: 'left' | 'right', k: number): void {
  const s = side === 'left' ? -1 : 1;
  for (const f of ['Index', 'Middle', 'Ring', 'Little'])
    for (const [i, j] of ['Proximal', 'Intermediate', 'Distal'].entries()) rot(side + f + j, 0, 0, s * k * [1.3, 1.5, 1][i]!);
  rot(side + 'ThumbProximal', 0, s * -0.5 * k, 0);
  rot(side + 'ThumbDistal', 0, s * -0.7 * k, 0);
}

export interface Marks { hand: number[]; handL: number[]; head: number[]; wd: number[]; wdL: number[]; chest: number[]; shR: number[]; shL: number[]; pelvis: number[]; draw: boolean; nock: boolean; charge: number; sway: number }

/** Strikes a pose; returns the anchors in game model units (f, r, u). */
export function pose(anim: HumanAnim, frame: number, weapon: WeaponKind, shield: boolean): Marks {
  const n = HUMAN_FRAMES[anim];
  const e = anim === 'death' || SWINGS.has(anim) ? (n > 1 ? frame / (n - 1) : 0) : frame / n;
  const spec = { cls: null, body: 'f', skin: 0, hair: 0, hairColor: 0, tier: 0, weapon, shield: shield ? 1 : 0 } as HumanSpec;
  const p: HumanPose = poseOf(anim, e, weapon, spec);
  turn.rotation.set(0, 0, 0);
  turn.position.set(0, 0, 0);
  turn.scale.setScalar(1);
  vrm.humanoid.resetNormalizedPose();
  turn.updateMatrixWorld(true);
  const r = (k: string): V3 => rest[k]!.pos;
  const armL = r('rightUpperArm').distanceTo(r('rightLowerArm')) + r('rightLowerArm').distanceTo(r('rightHand'));
  const legL = r('rightUpperLeg').distanceTo(r('rightLowerLeg')) + r('rightLowerLeg').distanceTo(r('rightFoot'));
  const kA = (armL / ARM) * 0.98;
  const kL = legL / LEG;
  const hips = bone('hips')!;
  hips.position.y += p.bob * kL;
  hips.position.z += flip * p.lean * 0.25 * kL;
  rot('hips', p.lean * 0.5, -p.twist * 0.25, 0);
  // long legs sit by their own measure: the seat at knee height, the ground right under the hips
  const thigh = r('rightUpperLeg').distanceTo(r('rightLowerLeg'));
  const shin = r('rightLowerLeg').distanceTo(r('rightFoot'));
  const ankle = r('rightFoot').y;
  const chair = anim === 'seat' || anim === 'eat';
  const floor = anim === 'sit';
  if (chair) hips.position.y += shin + ankle + 0.02 - r('rightUpperLeg').y - p.bob * kL;
  if (floor) hips.position.y += 0.13 - r('rightUpperLeg').y - p.bob * kL;
  const lean = p.lean * 2.4;
  rot('spine', lean * 0.4, p.twist * 0.35, 0);
  rot('chest', lean * 0.4, p.twist * 0.45, 0);
  rot('neck', -lean * 0.3 + p.nod * 0.3, -p.twist * 0.3, 0);
  rot('head', -lean * 0.3 + p.nod * 0.5, -p.twist * 0.25, 0);
  turn.updateMatrixWorld(true);
  // hands: the offset from the drawn figure's shoulder, in arm lengths
  const hand = (side: 'left' | 'right', h: readonly number[]): void => {
    const s = side === 'right' ? 1 : -1;
    const sh = at(bone(side + 'UpperArm')!);
    const c = Math.cos(p.twist);
    const q = Math.sin(p.twist);
    const sf = p.lean - q * s * SHOULDER_R;
    const sr = c * s * SHOULDER_R;
    const t = V(-(h[1]! - sr) * kA + sh.x, (h[2]! - SHOULDER_U - p.bob) * kA + sh.y, (h[0]! - sf) * kA + sh.z);
    // hands rest on the knees
    if (floor) t.set(-s * 0.11, thigh * 0.86, thigh * 0.72);
    limb(side, 'arm', t, V(-s * 0.55, -0.45, -0.7));
  };
  hand('right', p.hr);
  hand('left', p.hl);
  const foot = (side: 'left' | 'right', f: readonly number[]): void => {
    const s = side === 'right' ? 1 : -1;
    const hip = at(bone(side + 'UpperLeg')!);
    const width = Math.abs(rest[side + 'UpperLeg']!.pos.x);
    const t = V(-s * width * (0.75 + (Math.abs(f[1]!) - 0.075) * 9), rest[side + 'Foot']!.pos.y + f[2]! * kL, f[0]! * kL + hip.z * 0.2);
    if (chair) t.set(-s * width * 1.1, ankle, hip.z + thigh * 0.98);
    if (floor) t.set(-s * width * 1.6, ankle, hip.z + thigh * 0.95);
    if (p.fall && !p.swim) t.y = Math.max(t.y, hip.y - legL);
    limb(side, 'leg', t, V(-s * 0.12, 0, 1));
    setWorld(bone(side + 'Foot')!, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.min(0.9, Math.max(0, f[2]!) * 7 + Math.max(0, -f[0]! - 0.05) * 2.5), -s * 0.12, 0)));
  };
  foot('right', p.fr);
  foot('left', p.fl);
  // fists: the weapon leaves the hand on the thumb's side
  const wd = V(-p.wd[1], p.wd[2], p.wd[0]).normalize();
  const wdL = V(-p.wdL[1], p.wdL[2], p.wdL[0]).normalize();
  const fist = (side: 'left' | 'right', d: V3 | null): void => {
    const b = bone(side + 'Hand')!;
    const along = at(b).sub(at(bone(side + 'LowerArm')!)).normalize();
    if (d) setWorld(b, frameTo(V(0, 0, 1), V(side === 'right' ? -1 : 1, 0, 0), d, along));
    curl(side, d ? 1 : 0.35);
  };
  fist('right', weapon === 'none' || weapon === 'bow' || weapon === 'grimoire' || weapon === 'sack' ? null : wd);
  fist('left', weapon === 'dual' ? wdL : null);
  if (weapon === 'none' && (anim === 'attack' || anim === 'guard')) (curl('right', 1), curl('left', 1));
  const face = vrm.expressionManager;
  if (face) {
    for (const x of ['blink', 'angry', 'happy', 'relaxed', 'sad']) face.setValue(x, 0);
    if (p.closed) face.setValue('blink', 1);
    else if (p.squint) (face.setValue('sad', 0.6), face.setValue('blink', 0.6));
    else if (SWINGS.has(anim) && anim !== 'reach') face.setValue('angry', 0.5);
  }
  vrm.humanoid.update();
  vrm.scene.updateMatrixWorld(true);
  vrm.nodeConstraintManager?.update();
  // the game turns lying figures around their foot point (raster.ts, proj)
  turn.scale.setScalar(S);
  turn.updateMatrixWorld(true);
  settle(p);
  vrm.expressionManager?.update();
  const g = (o: V3): number[] => [o.z * S, -o.x * S, o.y * S].map((x) => Math.round(x * 1000) / 1000);
  // the middle of the fist, not the wrist
  const palm = (side: string): V3 => at(bone(side + 'Hand')!).lerp(at(bone(side + 'MiddleProximal') ?? bone(side + 'Hand')!), 0.8);
  const hd = at(bone('head')!);
  const m: Marks = {
    hand: g(palm('right')), handL: g(palm('left')), head: g(hd.add(V(0, 0.075 * cfg.head, 0))), wd: p.wd.map((x) => +x.toFixed(3)), wdL: p.wdL.map((x) => +x.toFixed(3)),
    chest: g(at(bone('upperChest') ?? bone('chest')!)), shR: g(at(bone('rightUpperArm')!)), shL: g(at(bone('leftUpperArm')!)), pelvis: g(at(bone('hips')!)),
    draw: p.draw, nock: p.nock, charge: +p.charge.toFixed(2), sway: +p.sway.toFixed(2),
  };
  fall = p.fall;
  offU = p.swim ? -0.52 : 0;
  return m;
}
let fall = 0;
let offU = 0;

/** Lets hair and cloth hang and trail: gravity plus the wind of the movement. */
function settle(p: HumanPose): void {
  const sb = vrm.springBoneManager;
  if (!sb) return;
  sb.joints.forEach((j) => {
    const s = j.settings as { gravityDir: V3; gravityPower: number };
    const u = j as unknown as { g0?: number };
    u.g0 ??= s.gravityPower;
    s.gravityDir.set(0, -1, -p.sway * 0.8).normalize();
    s.gravityPower = u.g0 + 0.05 + p.sway * 0.35;
  });
  sb.reset();
  for (let i = 0; i < 40; i++) sb.update(1 / 30);
}

/** Tiles of depth on each side of the foot point that the data sheets can hold (one step = 1/100 tile). */
const DEPTH = 1.27;
/** Rendered finer, then reduced: smooth edges without a soft picture. */
const FINE = 2;
const dataMats = new Map<string, THREE.Material>();
function group(name: string): number {
  for (const [k, g] of Object.entries(cfg.mask)) if (name.includes(k)) return g;
  return 0;
}
function layerOf(name: string): string {
  const names = Object.keys(cfg.layers);
  for (const l of names) if (cfg.layers[l]!.some((k) => name.includes(k))) return l;
  return cfg.extra ? '' : (names[0] ?? '');
}
/** Writes depth and colour group instead of colour. */
function dataMat(m: THREE.Material): THREE.Material {
  const src = m as THREE.MeshBasicMaterial;
  let d = dataMats.get(m.uuid);
  if (d) return d;
  const b = new THREE.MeshBasicMaterial({ map: src.map ?? null, side: THREE.DoubleSide, alphaTest: src.map && (src.alphaTest > 0 || src.transparent) ? 0.5 : 0, toneMapped: false });
  b.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vD;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vD = 10.0 + mvPosition.z;');
    sh.fragmentShader = 'varying float vD;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `gl_FragColor = vec4((floor(clamp(vD / ${(DEPTH * 2).toFixed(4)} + 0.5, 0.0, 1.0) * 254.0) + 1.0) / 255.0, ${group(m.name)}.0 / 255.0, 0.0, 1.0);`);
  };
  b.customProgramCacheKey = () => 'data' + group(m.name);
  dataMats.set(m.uuid, (d = b));
  return d;
}

function aim(dir: number, w: number, h: number, ax: number, ay: number, ppu: number): void {
  // direction 0 looks to the right of the screen, 2 toward the viewer
  const a = (dir * Math.PI) / 4;
  const yaw = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2 - a);
  const lie = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -fall);
  turn.quaternion.copy(yaw.multiply(lie));
  turn.position.set(0, 0, 0);
  if (offU) turn.position.copy(V(0, offU, 0).applyQuaternion(turn.quaternion));
  turn.updateMatrixWorld(true);
  cam.left = -ax / ppu;
  cam.right = (w - ax) / ppu;
  cam.top = ay / ppu;
  cam.bottom = -(h - ay) / ppu;
  cam.position.set(0, Math.sin(CAM) * 10, Math.cos(CAM) * 10);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
}
/** Renders the struck pose toward direction dir into a w × h picture with the foot point at (ax, ay), ppu pixels per tile. */
export function shoot(dir: number, w: number, h: number, ax: number, ay: number, ppu: number): HTMLCanvasElement {
  gl.setPixelRatio(1);
  gl.setSize(w, h, false);
  aim(dir, w, h, ax, ay, ppu);
  gl.render(scene, cam);
  return gl.domElement;
}

/** One group of poses on one pair of sheets. */
export interface Job { name: string; weapon: WeaponKind; shield: boolean; anims: HumanAnim[] }
interface Cell { w: number; h: number; ox: number; oy: number; c: HTMLCanvasElement; d: ImageData }
export interface Baked {
  /** Colour and data sheet (PNG data URLs). */
  color: string;
  data: string;
  /** animation → 8 directions × frames: x, y, w, h, and where the foot point is. */
  cells: Record<string, number[][]>;
  /** Sum of r, g, b and number of pixels, by colour group. */
  sums: number[][];
}
const meshes = (): THREE.Mesh[] => {
  const o: THREE.Mesh[] = [];
  vrm.scene.traverse((x) => ((x as THREE.Mesh).isMesh ? o.push(x as THREE.Mesh) : 0));
  return o;
};
const first = (m: THREE.Mesh): THREE.Material => (Array.isArray(m.material) ? m.material[0]! : m.material);

/** Poses, renders and packs one job for every layer. */
export function bake(job: Job, ppu: number): { layers: Record<string, Baked>; marks: Record<string, Marks[]> } {
  const W = Math.ceil(ppu * 2.6);
  const H = Math.ceil(ppu * 2.7);
  const ax = W / 2;
  const ay = Math.round(H * 0.6);
  const all = meshes();
  const mats = all.map((m) => m.material);
  const names = Object.keys(cfg.layers);
  const cells: Record<string, Record<string, Cell[]>> = {};
  const marks: Record<string, Marks[]> = {};
  const target = new THREE.WebGLRenderTarget(W * FINE, H * FINE, { colorSpace: THREE.NoColorSpace });
  const small = document.createElement('canvas');
  small.width = W;
  small.height = H;
  const sg = small.getContext('2d', { willReadFrequently: true })!;
  sg.imageSmoothingQuality = 'high';
  const raw = new Uint8Array(W * H * FINE * FINE * 4);
  gl.setPixelRatio(1);
  gl.setSize(W * FINE, H * FINE, false);
  for (const anim of job.anims) {
    marks[anim] = [];
    const n = HUMAN_FRAMES[anim];
    for (const l of names) (cells[l] ??= {})[anim] = new Array(8 * n);
    for (let f = 0; f < n; f++) {
      marks[anim]!.push(pose(anim, f, job.weapon, job.shield));
      for (let dir = 0; dir < 8; dir++) {
        aim(dir, W, H, ax, ay, ppu);
        for (const l of names) {
          all.forEach((m) => (m.visible = layerOf(first(m).name) === l));
          gl.setRenderTarget(null);
          gl.render(scene, cam);
          sg.clearRect(0, 0, W, H);
          sg.drawImage(gl.domElement, 0, 0, W, H);
          all.forEach((m, i) => (m.material = Array.isArray(mats[i]) ? (mats[i] as THREE.Material[]).map((x, j) => (j ? HIDE : dataMat(x))) : dataMat(mats[i] as THREE.Material)));
          gl.setRenderTarget(target);
          gl.render(scene, cam);
          gl.readRenderTargetPixels(target, 0, 0, W * FINE, H * FINE, raw);
          gl.setRenderTarget(null);
          all.forEach((m, i) => (m.material = mats[i]!));
          cells[l]![anim]![dir * n + f] = trim(sg.getImageData(0, 0, W, H), raw, W, H, ax, ay);
        }
      }
    }
  }
  all.forEach((m) => (m.visible = true));
  target.dispose();
  const layers: Record<string, Baked> = {};
  for (const l of names) layers[l] = pack(cells[l]!);
  return { layers, marks };
}
const HIDE = new THREE.MeshBasicMaterial({ visible: false });

function trim(im: ImageData, raw: Uint8Array, W: number, H: number, ax: number, ay: number): Cell {
  // nearest surface of every block of fine pixels
  const D = new Uint8Array(W * H);
  const G = new Uint8Array(W * H);
  const RW = W * FINE;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let d = 0;
      let g = 0;
      for (let j = 0; j < FINE; j++)
        for (let i = 0; i < FINE; i++) {
          const k = ((H * FINE - 1 - (y * FINE + j)) * RW + x * FINE + i) * 4;
          if (raw[k]! > d) (d = raw[k]!), (g = raw[k + 1]!);
        }
      D[y * W + x] = d;
      G[y * W + x] = g;
    }
  // contour lines lie outside the surface: they take the depth of their neighbour
  const a = im.data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  const out = new ImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      if (a[k * 4 + 3]! < 8) continue;
      let d = D[k]!;
      let g = G[k]!;
      for (let r = 1; !d && r <= 3; r++)
        for (let j = -r; j <= r; j++)
          for (let i = -r; i <= r; i++) {
            const q = (y + j) * W + x + i;
            if (x + i >= 0 && x + i < W && y + j >= 0 && y + j < H && D[q]! > d) (d = D[q]!), (g = G[q]!);
          }
      out.data[k * 4] = d || 1;
      out.data[k * 4 + 1] = g;
      out.data[k * 4 + 3] = 255;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  const c = document.createElement('canvas');
  if (x1 < 0) return { w: 0, h: 0, ox: 0, oy: 0, c, d: new ImageData(1, 1) };
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.putImageData(out, -x0, -y0);
  const d = g.getImageData(0, 0, w, h);
  g.clearRect(0, 0, w, h);
  g.putImageData(im, -x0, -y0);
  return { w, h, ox: ax - x0, oy: ay - y0, c, d };
}

/** Shelf packing, tallest first. */
function pack(anims: Record<string, Cell[]>): Baked {
  const list = Object.values(anims).flat().filter((c) => c.w);
  const area = list.reduce((s, c) => s + (c.w + 1) * (c.h + 1), 0);
  const width = Math.min(4096, Math.ceil(Math.sqrt(area) * 1.05) + 40);
  const spot = new Map<Cell, [number, number]>();
  let x = 0, y = 0, row = 0;
  for (const c of [...list].sort((a, b) => b.h - a.h)) {
    if (x + c.w > width) (x = 0), (y += row + 1), (row = 0);
    spot.set(c, [x, y]);
    x += c.w + 1;
    row = Math.max(row, c.h);
  }
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = Math.max(1, y + row);
    return [c, c.getContext('2d')!];
  };
  const [color, cg] = mk();
  const [data, dg] = mk();
  const sums = Array.from({ length: 8 }, () => [0, 0, 0, 0]);
  for (const c of list) {
    const [px, py] = spot.get(c)!;
    cg.drawImage(c.c, px, py);
    dg.putImageData(c.d, px, py);
    const im = c.c.getContext('2d')!.getImageData(0, 0, c.w, c.h).data;
    for (let i = 0; i < im.length; i += 28) {
      if (im[i + 3]! < 250) continue;
      const s = sums[c.d.data[i + 1]! & 7]!;
      s[0]! += im[i]!, s[1]! += im[i + 1]!, s[2]! += im[i + 2]!, s[3]!++;
    }
  }
  const cells: Record<string, number[][]> = {};
  for (const [k, v] of Object.entries(anims)) cells[k] = v.map((c) => (c.w ? [...spot.get(c)!, c.w, c.h, c.ox, c.oy] : []));
  return { color: color.toDataURL('image/png'), data: data.toDataURL('image/png'), cells, sums };
}
Object.assign(window, { rig: { load, pose, shoot, bake, HUMAN_FRAMES } });

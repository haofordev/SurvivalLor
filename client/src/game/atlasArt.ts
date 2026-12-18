/**
 * Atlas art (2026-12-18): lair entrances by theme, the reward chest of a cleared lair, lore notes, the boat under a
 * player on deep water, and NPC looks. All drawn procedurally with ctx at (u, 0, 0, u, ax, ay): one unit = one tile
 * width at the foot point (ax, ay) of the thing (upright billboard, y up is negative).
 */
import type { LairTheme, Look, NpcRole, NpcState, PlayerState, ClassId, ItemId } from '../../../shared/index';
import type { PlayerView } from './entities';

/** Height of a lair entrance above the ground, tiles (labels). */
export const LAIR_TOP: Record<LairTheme, number> = {
  cave: 1.5,
  mine: 1.6,
  factory: 1.9,
  hospital: 1.2,
  sewer: 0.5,
  ruin: 1.8,
  nest: 0.9,
  subway: 1.2,
};

function poly(ctx: CanvasRenderingContext2D, pts: number[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

function dark(ctx: CanvasRenderingContext2D, active: boolean, now: number, seed: number): string {
  if (!active) return '#100c0c';
  const p = 0.5 + 0.5 * Math.sin(now * 0.003 + seed);
  return `rgb(${Math.round(40 + 40 * p)},8,10)`;
}

/** Entrance of a lair by theme. ctx: (u,0,0,u,ax,ay). active: red glow from inside. */
export function drawLairEntrance(ctx: CanvasRenderingContext2D, theme: LairTheme, active: boolean, now: number, seed: number): void {
  const hole = dark(ctx, active, now, seed);
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 0.02, 0.95, 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  switch (theme) {
    case 'cave': {
      ctx.fillStyle = '#5a524a';
      poly(ctx, [-0.95, 0.05, -0.8, -0.8, -0.35, -1.4, 0.2, -1.5, 0.7, -1.1, 0.95, 0.05]);
      ctx.fill();
      ctx.fillStyle = '#6e665c';
      poly(ctx, [-0.8, -0.8, -0.35, -1.4, 0.2, -1.5, 0.05, -1.1, -0.4, -0.95]);
      ctx.fill();
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.moveTo(-0.5, 0.02);
      ctx.quadraticCurveTo(-0.5, -0.95, 0, -0.98);
      ctx.quadraticCurveTo(0.5, -0.95, 0.5, 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8d0bc';
      for (const x of [-0.35, -0.15, 0.1, 0.3]) {
        poly(ctx, [x - 0.05, -0.88, x + 0.05, -0.88, x, -0.7]);
        ctx.fill();
      }
      break;
    }
    case 'mine': {
      ctx.fillStyle = '#5c5048';
      poly(ctx, [-0.95, 0.05, -0.85, -0.9, 0.85, -0.95, 0.95, 0.05]);
      ctx.fill();
      ctx.fillStyle = hole;
      ctx.fillRect(-0.45, -0.95, 0.9, 0.97);
      ctx.fillStyle = '#7a5530';
      ctx.fillRect(-0.55, -1.05, 0.14, 1.07);
      ctx.fillRect(0.41, -1.05, 0.14, 1.07);
      ctx.fillRect(-0.62, -1.18, 1.24, 0.16);
      ctx.fillStyle = 'rgba(255,220,160,0.2)';
      ctx.fillRect(-0.55, -1.05, 0.04, 1.07);
      // rails
      ctx.strokeStyle = '#8a8a90';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(-0.2, 0.02);
      ctx.lineTo(-0.12, -0.4);
      ctx.moveTo(0.2, 0.02);
      ctx.lineTo(0.12, -0.4);
      ctx.stroke();
      // lantern
      ctx.fillStyle = active ? '#ff6a3a' : '#e8c060';
      ctx.beginPath();
      ctx.arc(0.48, -1.25, 0.07, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'factory': {
      ctx.fillStyle = '#6a6a70';
      ctx.fillRect(-0.95, -1.6, 1.9, 1.62);
      ctx.fillStyle = '#58585e';
      ctx.fillRect(-0.95, -1.6, 1.9, 0.18);
      ctx.fillStyle = '#505056';
      ctx.fillRect(0.55, -2.1, 0.25, 0.5);
      ctx.fillStyle = hole;
      ctx.fillRect(-0.5, -1.05, 1.0, 1.07);
      // half-open shutter
      ctx.fillStyle = '#8a8a8e';
      ctx.fillRect(-0.5, -1.05, 1.0, 0.45);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 0.025;
      for (let k = 1; k < 5; k++) {
        ctx.beginPath();
        ctx.moveTo(-0.5, -1.05 + k * 0.09);
        ctx.lineTo(0.5, -1.05 + k * 0.09);
        ctx.stroke();
      }
      // hazard stripes
      ctx.fillStyle = '#e0b030';
      ctx.fillRect(-0.5, -0.62, 1.0, 0.05);
      break;
    }
    case 'hospital': {
      ctx.fillStyle = '#c8c4bc';
      ctx.fillRect(-0.9, -0.55, 1.8, 0.57);
      ctx.fillStyle = hole;
      poly(ctx, [-0.5, 0.02, -0.4, -0.45, 0.4, -0.45, 0.5, 0.02]);
      ctx.fill();
      ctx.fillStyle = '#a8a49c';
      for (let k = 0; k < 4; k++) ctx.fillRect(-0.46 + k * 0.03, -0.12 - k * 0.1, 0.92 - k * 0.06, 0.04);
      // red cross sign
      ctx.fillStyle = '#f0ece4';
      ctx.fillRect(-0.2, -1.15, 0.4, 0.4);
      ctx.fillStyle = '#d82a2a';
      ctx.fillRect(-0.05, -1.1, 0.1, 0.3);
      ctx.fillRect(-0.15, -1.0, 0.3, 0.1);
      ctx.fillStyle = '#8a8a90';
      ctx.fillRect(-0.02, -0.75, 0.04, 0.22);
      break;
    }
    case 'sewer': {
      // round grate in the ground
      ctx.fillStyle = '#4a4a50';
      ctx.beginPath();
      ctx.ellipse(0, -0.05, 0.6, 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.ellipse(0, -0.05, 0.48, 0.21, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6a6a72';
      ctx.lineWidth = 0.05;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(k * 0.16, -0.24);
        ctx.lineTo(k * 0.16, 0.14);
        ctx.stroke();
      }
      // grate lifted aside
      ctx.fillStyle = '#5a5a62';
      ctx.beginPath();
      ctx.ellipse(0.62, -0.25, 0.32, 0.12, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(120,160,80,0.35)';
      ctx.beginPath();
      ctx.ellipse(-0.1, -0.02, 0.3, 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'ruin': {
      ctx.fillStyle = '#7a7266';
      ctx.fillRect(-0.85, -1.6, 0.3, 1.62);
      ctx.fillRect(0.55, -1.25, 0.3, 1.27);
      ctx.beginPath();
      ctx.moveTo(-0.85, -1.6);
      ctx.quadraticCurveTo(0, -2.05, 0.6, -1.5);
      ctx.lineTo(0.55, -1.25);
      ctx.quadraticCurveTo(0, -1.7, -0.55, -1.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.moveTo(-0.55, 0.02);
      ctx.lineTo(-0.55, -1.0);
      ctx.quadraticCurveTo(0, -1.4, 0.55, -0.95);
      ctx.lineTo(0.55, 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(80,110,60,0.55)';
      ctx.fillRect(-0.85, -0.7, 0.12, 0.5);
      ctx.fillRect(0.7, -1.1, 0.1, 0.4);
      break;
    }
    case 'nest': {
      // organic pit with ribs
      ctx.fillStyle = '#3a2a26';
      ctx.beginPath();
      ctx.ellipse(0, -0.08, 0.85, 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.ellipse(0, -0.08, 0.6, 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d8ccb4';
      ctx.lineWidth = 0.06;
      ctx.lineCap = 'round';
      for (let k = 0; k < 6; k++) {
        const x = -0.7 + k * 0.28;
        ctx.beginPath();
        ctx.moveTo(x, -0.05);
        ctx.quadraticCurveTo(x * 0.6, -0.8, x * 0.25, -0.75);
        ctx.stroke();
      }
      break;
    }
    case 'subway': {
      ctx.fillStyle = '#5a5a60';
      ctx.fillRect(-0.7, -0.4, 1.4, 0.42);
      ctx.fillStyle = hole;
      poly(ctx, [-0.5, 0.02, -0.5, -0.35, 0.5, -0.35, 0.5, 0.02]);
      ctx.fill();
      ctx.fillStyle = '#7a7a80';
      for (let k = 0; k < 3; k++) ctx.fillRect(-0.5, -0.25 + k * 0.1, 1.0, 0.03);
      // railings and the M sign
      ctx.fillStyle = '#3a3a40';
      ctx.fillRect(-0.72, -0.85, 0.05, 0.5);
      ctx.fillRect(0.67, -0.85, 0.05, 0.5);
      ctx.fillRect(-0.72, -0.85, 1.44, 0.05);
      ctx.fillStyle = '#c83a2a';
      ctx.fillRect(-0.16, -1.25, 0.32, 0.32);
      ctx.fillStyle = '#fff';
      ctx.font = '700 0.26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('M', 0, -1.08);
      ctx.textBaseline = 'alphabetic';
      break;
    }
  }
  if (active) {
    // red glow spilling out of the hole
    const p = 0.5 + 0.5 * Math.sin(now * 0.004 + seed);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -0.3, 0, 0, -0.3, 1.1);
    g.addColorStop(0, `rgba(255,40,30,${(0.22 + 0.15 * p).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,20,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1.1, -1.4, 2.2, 2.2);
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** Reward chest of a cleared lair (sparkles while it is claimable). */
export function drawRewardChest(ctx: CanvasRenderingContext2D, claimable: boolean, now: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 0.02, 0.36, 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = claimable ? '#c9951f' : '#6a5a40';
  ctx.fillRect(-0.3, -0.36, 0.6, 0.36);
  ctx.fillStyle = claimable ? '#e0ad2c' : '#7a6a4e';
  ctx.beginPath();
  ctx.moveTo(-0.3, -0.36);
  ctx.ellipse(0, -0.36, 0.3, 0.15, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,24,6,0.85)';
  ctx.lineWidth = 0.03;
  ctx.strokeRect(-0.3, -0.36, 0.6, 0.36);
  ctx.fillStyle = claimable ? '#fff0a8' : '#9a8a6a';
  ctx.fillRect(-0.04, -0.4, 0.08, 0.1);
  if (claimable) {
    for (let i = 0; i < 4; i++) {
      const e = (now * 0.0007 + i / 4) % 1;
      const a = Math.sin(e * Math.PI);
      ctx.fillStyle = `rgba(255,236,140,${a.toFixed(3)})`;
      const x = Math.sin(i * 2.4) * 0.3;
      const y = -0.5 - e * 0.5;
      const r = 0.06 * a;
      ctx.beginPath();
      ctx.moveTo(x, y - r * 2);
      ctx.lineTo(x + r * 0.5, y);
      ctx.lineTo(x, y + r * 2);
      ctx.lineTo(x - r * 0.5, y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** A lore note: paper pinned under a stone, glowing softly while unread. */
export function drawNote(ctx: CanvasRenderingContext2D, unread: boolean, now: number): void {
  if (unread) {
    const p = 0.5 + 0.5 * Math.sin(now * 0.004);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -0.08, 0, 0, -0.08, 0.5);
    g.addColorStop(0, `rgba(255,236,170,${(0.3 + 0.2 * p).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-0.5, -0.6, 1, 1);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(0.02, 0.01, 0.24, 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.transform(1, 0, -0.4, 0.5, 0, 0);
  ctx.fillStyle = unread ? '#f2e8cc' : '#bab09a';
  ctx.fillRect(-0.2, -0.24, 0.4, 0.3);
  ctx.strokeStyle = 'rgba(80,60,40,0.6)';
  ctx.lineWidth = 0.02;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(-0.15, -0.18 + k * 0.06);
    ctx.lineTo(0.14 - (k % 2) * 0.06, -0.18 + k * 0.06);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#6e6a62';
  ctx.beginPath();
  ctx.ellipse(0.1, -0.08, 0.07, 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A small wooden boat around a player's feet, facing screen angle `a` (0 = right). ctx: (u,0,0,u,ax,ay), u = one tile.
 * Back pass (before the player): the whole hull. Front pass (after): the near half of the hull side, hiding the legs.
 */
export function drawBoat(ctx: CanvasRenderingContext2D, a: number, front: boolean, now: number): void {
  const bob = Math.sin(now * 0.004) * 0.02;
  const L = 0.62;
  const W = 0.3;
  const hull = () => {
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.quadraticCurveTo(0.15, -W * 1.5, -L, -W);
    ctx.lineTo(-L, W);
    ctx.quadraticCurveTo(0.15, W * 1.5, L, 0);
    ctx.closePath();
  };
  ctx.save();
  ctx.translate(0, bob);
  if (front) {
    // only what lies below the player's feet on screen
    ctx.beginPath();
    ctx.rect(-1, -0.02, 2, 1);
    ctx.clip();
  }
  ctx.scale(1, 0.5);
  ctx.rotate(a);
  if (!front) {
    ctx.strokeStyle = 'rgba(220,240,255,0.45)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.ellipse(0, 0, L + 0.18, W * 1.8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#5a3a1e';
  hull();
  ctx.fill();
  ctx.save();
  ctx.translate(0.03, 0);
  ctx.scale(0.82, 0.7);
  ctx.fillStyle = front ? 'rgba(0,0,0,0)' : '#8a5e32';
  hull();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#3a2410';
  ctx.lineWidth = 0.05;
  hull();
  ctx.stroke();
  ctx.restore();
}

const NPC_HELD: Partial<Record<NpcRole, ItemId>> = { smith: 'stone_pickaxe', scout: 'bow', elder: 'wood_staff' };
const NPC_CLASS: Partial<Record<NpcRole, ClassId>> = { smith: 'warrior', scout: 'ranger', medic: 'healer', elder: 'druid' };

/** NPC → a PlayerView the character renderer can draw (look from NpcState.look 0..7). Cached per id. */
export function npcView(n: NpcState, cache: Map<string, PlayerView>): PlayerView {
  let v = cache.get(n.id);
  if (!v) {
    const k = n.look | 0;
    const look: Look = { body: k % 2 ? 'f' : 'm', skin: (k * 3) % 6, hair: (k * 5 + 1) % 8, hairColor: (k * 3 + 2) % 8 };
    const st: PlayerState = {
      id: n.id,
      name: n.name,
      x: n.x,
      y: n.y,
      a: n.a,
      hp: 1,
      maxHp: 1,
      dead: false,
      held: NPC_HELD[n.role] ?? null,
      swing: 0,
      admin: false,
      level: 1,
      town: null,
      cls: NPC_CLASS[n.role],
      look,
    };
    v = { id: n.id, x: n.x, y: n.y, a: n.a, state: st, swingAt: -1e9, flashAt: -1e9, castAt: -1e9, castSkill: null, speed: 0, deadAt: -1e9 };
    cache.set(n.id, v);
  }
  // NPCs walk slowly between snapshots: ease toward the latest position
  const dx = n.x - v.x;
  const dy = n.y - v.y;
  const d = Math.hypot(dx, dy);
  if (d > 4) {
    v.x = n.x;
    v.y = n.y;
    v.speed = 0;
  } else if (d > 0.01) {
    const step = Math.min(d, 0.05);
    v.x += (dx / d) * step;
    v.y += (dy / d) * step;
    v.a = Math.atan2(dy, dx);
    v.speed = 1.2;
  } else {
    v.speed = 0;
    v.a = n.a;
  }
  v.state.x = v.x;
  v.state.y = v.y;
  v.state.a = v.a;
  return v;
}

/**
 * Drawn live every frame: lore notes, the boat under a player on deep water, the glow of an attuned waystone and the barrier of
 * the zone gates. Notes, boats and glow: ctx at (u, 0, 0, u, ax, ay), one unit = one upright tile at the foot point (ax, ay).
 * Standing things (lairs, waystones, docks) are pictures of art/landmarks.ts.
 */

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

/** Live light of an attuned waystone: a breathing glow and motes rising along the pillar. ctx: (u,0,0,u,ax,ay). */
export function drawWaystoneGlow(ctx: CanvasRenderingContext2D, now: number): void {
  const p = 0.5 + 0.5 * Math.sin(now * 0.003);
  ctx.globalCompositeOperation = 'lighter';
  const gr = ctx.createRadialGradient(0, -1.1, 0, 0, -1.1, 1.1);
  gr.addColorStop(0, `rgba(120,200,255,${(0.16 + 0.12 * p).toFixed(3)})`);
  gr.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(-1.1, -2.2, 2.2, 2.2);
  for (let i = 0; i < 6; i++) {
    const e = (now * 0.0004 + i / 6) % 1;
    ctx.fillStyle = `rgba(160,225,255,${(0.85 * Math.sin(e * Math.PI)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(Math.sin(i * 2.3 + now * 0.001) * 0.4, -0.2 - e * 2, 0.03, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * Zone gate (⛩️) posts and crossbars at one gate tile. Everything in device px: `post(x, y, h)` returns the screen
 * points; the caller passes the four corners of the barrier and the posts at the ends of the opening.
 * open: the own level passes (teal glow) or not (red).
 */
export function drawGateBarrier(
  ctx: CanvasRenderingContext2D,
  a: [number, number],
  b: [number, number],
  h: number,
  open: boolean,
  now: number,
  postA: boolean,
  postB: boolean,
): void {
  const p = 0.5 + 0.5 * Math.sin(now * 0.004 + a[0] * 0.01);
  const rgb = open ? '90,230,200' : '255,70,60';
  // the barrier: a vertical glowing curtain between a and b
  const gr = ctx.createLinearGradient(0, a[1] - h, 0, a[1]);
  gr.addColorStop(0, `rgba(${rgb},0)`);
  gr.addColorStop(1, `rgba(${rgb},${((open ? 0.22 : 0.4) + 0.12 * p).toFixed(3)})`);
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(b[0], b[1] - h);
  ctx.lineTo(a[0], a[1] - h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(${rgb},${(0.5 + 0.3 * p).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, h * 0.02);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  // torii: crossbar on top, posts at the ends of the opening
  const pw = Math.max(2, h * 0.09);
  ctx.fillStyle = '#8a2a20';
  for (const [on, q] of [[postA, a], [postB, b]] as const) {
    if (!on) continue;
    ctx.fillRect(q[0] - pw / 2, q[1] - h, pw, h);
    ctx.fillStyle = '#2a1a14';
    ctx.fillRect(q[0] - pw * 0.7, q[1] - pw * 0.6, pw * 1.4, pw * 0.6);
    ctx.fillStyle = '#8a2a20';
  }
  ctx.strokeStyle = '#a8342a';
  ctx.lineWidth = pw * 0.9;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1] - h * 0.82);
  ctx.lineTo(b[0], b[1] - h * 0.82);
  ctx.stroke();
  ctx.strokeStyle = '#2a1a14';
  ctx.lineWidth = pw * 1.1;
  ctx.beginPath();
  ctx.moveTo(a[0] - (b[0] - a[0]) * 0.08, a[1] - h - (b[1] - a[1]) * 0.08);
  ctx.lineTo(b[0] + (b[0] - a[0]) * 0.08, b[1] - h + (b[1] - a[1]) * 0.08);
  ctx.stroke();
}

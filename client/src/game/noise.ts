/** Periodic fractal noise texture for ground, cliffs and foliage (built once, about 1 ms). */
import { rng } from '../util/color';

const N = 256;
const M = N - 1;
/** Lattice cells of the lowest octave across the texture. */
const CELLS = 16;
export const NOISE_CELL = N / CELLS;

const tex = ((): Float32Array => {
  const out = new Float32Array(N * N);
  const r = rng(90210);
  let amp = 1;
  let norm = 0;
  for (let cells = CELLS; cells <= 128; cells *= 2) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = r();
    const st = N / cells;
    for (let y = 0; y < N; y++) {
      const gy = Math.floor(y / st);
      let fy = y / st - gy;
      fy = fy * fy * (3 - 2 * fy);
      const y1 = ((gy + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const gx = Math.floor(x / st);
        let fx = x / st - gx;
        fx = fx * fx * (3 - 2 * fx);
        const x1 = (gx + 1) % cells;
        const a = g[gy * cells + gx] + (g[gy * cells + x1] - g[gy * cells + gx]) * fx;
        const b = g[y1 + gx] + (g[y1 + x1] - g[y1 + gx]) * fx;
        out[y * N + x] += (a + (b - a) * fy) * amp;
      }
    }
    norm += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, (out[i] / norm - 0.5) * 1.9 + 0.5));
  return out;
})();

/** Noise 0..1 at (x, y) texels, bilinear, period 256. Features of size F units: call with coordinates × NOISE_CELL / F. */
export function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const x0 = ix & M;
  const x1 = (ix + 1) & M;
  const y0 = (iy & M) * N;
  const y1 = ((iy + 1) & M) * N;
  const a = tex[y0 + x0];
  const b = tex[y1 + x0];
  const t = a + (tex[y0 + x1] - a) * fx;
  return t + (b + (tex[y1 + x1] - b) * fx - t) * fy;
}

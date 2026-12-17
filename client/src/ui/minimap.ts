/**
 * Minimap (bottom-right HUD corner) and the full world map (M), both showing the WHOLE world.
 * The terrain is rendered once into an offscreen canvas from the welcome terrain; overlays (houses with their
 * biome, nests, the boss lair, players, discovered treasures, the days 1–2 safe circle, own position and facing)
 * are redrawn at ~10 Hz. Call `update(now)` every frame; it throttles itself.
 */
import { BIOMES, EARLY_DAYS, NEST_RADIUS, NEST_TIER_BONUS, TREASURES, Terrain, fenceRadius, safeRadius } from '../../../shared/index';
import type { BiomeId } from '../../../shared/index';
import type { Scene } from '../game/render';
import { emojiSprite } from '../game/sprites';
import { MAP_COLORS, MAP_DEEP_WATER, type RGB } from '../game/terrain';
import { TIER_COLOR, type Treasures } from '../game/treasures';
import { nameColor, tileHash } from '../util/color';
import { el } from '../util/dom';
import { Panel } from './panel';
import './minimap.css';

/** What the map reads from the game (Game satisfies it). */
export type MapScene = Pick<Scene, 'world' | 'self' | 'players' | 'landmarks' | 'time' | 'username' | 'townId' | 'home' | 'nameOf'>;

/** Pixels per tile of the pre-rendered terrain. */
const BASE_PX = 4;
const REDRAW_MS = 100;
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

export const BIOME_TINT: Record<BiomeId, string> = { forest: '#56b84a', rocky: '#c2b49c', meadow: '#ecd55a' };
const OWN_HOUSE = '#ffd24a';
const NEST_FILL = 'rgba(150,18,18,0.6)';
const NEST_STROKE = '#ff4a3a';
const NEST_DEAD_FILL = 'rgba(90,90,90,0.4)';
const NEST_DEAD_STROKE = 'rgba(170,170,170,0.7)';

type G = CanvasRenderingContext2D;

export class Minimap {
  /** Corner widget: add with hud.addOverlay(). */
  readonly root: HTMLElement;
  /** Full map panel: put it in the game's panels record. */
  readonly panel: MapPanel;
  private readonly mini: HTMLCanvasElement;
  private readonly coords: HTMLElement;
  private readonly base: HTMLCanvasElement;
  private lastDraw = -1e9;
  private coordText = '';

  constructor(
    private readonly sc: MapScene,
    private readonly treasures: Treasures,
    openFull: () => void,
    onClose: () => void,
  ) {
    this.base = renderTerrain(sc.world);
    this.mini = el('canvas', { class: 'minimap-canvas' });
    this.coords = el('span', { class: 'minimap-coords' });
    this.root = el(
      'div',
      { class: 'minimap', title: 'Bản đồ thế giới (M)', onclick: () => openFull() },
      [this.mini, el('div', { class: 'minimap-cap' }, [el('span', {}, [el('kbd', { text: 'M' }), ' Bản đồ']), this.coords])],
    );
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.panel = new MapPanel(onClose, () => this.drawFull(performance.now()));
  }

  /** Every frame; redraws at most every REDRAW_MS. */
  update(now: number): void {
    if (now - this.lastDraw < REDRAW_MS) return;
    this.lastDraw = now;
    const self = this.sc.self;
    const ct = `${Math.floor(self.x)}, ${Math.floor(self.y)}`;
    if (ct !== this.coordText) {
      this.coordText = ct;
      this.coords.textContent = ct;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const css = this.mini.clientWidth || 172;
    const D = Math.round(css * dpr);
    if (this.mini.width !== D || this.mini.height !== D) {
      this.mini.width = D;
      this.mini.height = D;
    }
    const g = this.mini.getContext('2d');
    if (g && D > 0) this.drawMap(g, D, dpr, false, now);
    if (this.panel.isOpen) this.drawFull(now);
  }

  private drawFull(now: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const css = Math.max(240, Math.min(940, Math.min(window.innerHeight - 130, window.innerWidth - 360)));
    const c = this.panel.canvas;
    const D = Math.round(css * dpr);
    if (c.width !== D) {
      c.width = D;
      c.height = D;
      c.style.width = `${css}px`;
      c.style.height = `${css}px`;
    }
    const g = c.getContext('2d');
    if (g) this.drawMap(g, D, dpr, true, now);
    const sc = this.sc;
    const homes = sc.world.cores.size;
    let nests = 0;
    let destroyed = 0;
    for (const lm of sc.landmarks.values()) {
      if (lm.kind !== 'nest') continue;
      if (lm.active) nests++;
      else destroyed++;
    }
    const early = sc.time.day <= EARLY_DAYS;
    this.panel.setInfo(
      `📍 Bạn ở (${Math.floor(sc.self.x)}, ${Math.floor(sc.self.y)}) · Ngày ${sc.time.day}` +
        ` · ${homes} nhà · ${nests} ổ quái${destroyed ? ` (${destroyed} đã diệt)` : ''} · ${this.treasures.known.size} rương đã thấy` +
        (early ? ` · Ngày 1–${EARLY_DAYS}: đừng ra khỏi vòng đỏ quanh nhà!` : ''),
    );
  }

  /** Whole-world map into a D×D device-px canvas. */
  private drawMap(g: G, D: number, dpr: number, full: boolean, now: number): void {
    const sc = this.sc;
    const world = sc.world;
    const k = D / Math.max(world.w, world.h);
    const ox = (D - world.w * k) / 2;
    const oy = (D - world.h * k) / 2;
    const X = (x: number) => ox + x * k;
    const Y = (y: number) => oy + y * k;
    const u = dpr; // one CSS px

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#17283a';
    g.fillRect(0, 0, D, D);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.base, ox, oy, world.w * k, world.h * k);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // Days 1–2: everything beyond the safe circle around the own house is monster territory.
    const home = sc.home;
    if (home && sc.time.day <= EARLY_DAYS) {
      const cx = X(home.x + 0.5);
      const cy = Y(home.y + 0.5);
      const R = safeRadius(home.level ?? 1) * k;
      g.fillStyle = 'rgba(55,0,0,0.34)';
      g.beginPath();
      g.rect(ox, oy, world.w * k, world.h * k);
      g.moveTo(cx + R, cy);
      g.arc(cx, cy, R, 0, Math.PI * 2, true);
      g.fill();
      g.setLineDash([4 * u, 3 * u]);
      g.lineDashOffset = -now * 0.01 * u;
      g.strokeStyle = 'rgba(255,80,64,0.95)';
      g.lineWidth = (full ? 2 : 1.4) * u;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }

    // Nests and the boss lair.
    for (const lm of sc.landmarks.values()) {
      const cx = X(lm.x + 0.5);
      const cy = Y(lm.y + 0.5);
      if (lm.kind === 'nest') {
        // Standing nest: red; its boss out: pulsing ring + crown; destroyed (waiting to be rebuilt): dim grey.
        const r = Math.max(3 * u, NEST_RADIUS * k);
        const dead = !lm.active;
        g.fillStyle = dead ? NEST_DEAD_FILL : NEST_FILL;
        g.strokeStyle = dead ? NEST_DEAD_STROKE : NEST_STROKE;
        g.lineWidth = 1.2 * u;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (lm.active && lm.lord) {
          const p = (now % 1000) / 1000;
          g.strokeStyle = `rgba(255,74,58,${(0.9 * (1 - p)).toFixed(3)})`;
          g.lineWidth = 1.5 * u;
          g.beginPath();
          g.arc(cx, cy, r + (1.5 + p * (full ? 9 : 5)) * u, 0, Math.PI * 2);
          g.stroke();
        }
        if (full) {
          if (dead) g.globalAlpha = 0.45;
          emoji(g, '☠️', cx, cy, Math.max(12 * u, r * 1.1));
          g.globalAlpha = 1;
          if (lm.active && lm.lord) emoji(g, '👑', cx + r * 0.75, cy - r * 0.75, Math.max(11 * u, r * 0.8));
          const sub = dead
            ? 'đã diệt'
            : lm.lord
              ? '👑 Chúa ổ'
              : lm.left === 0
                ? 'Chúa ổ sắp ra'
                : lm.left !== undefined && lm.total !== undefined
                  ? `còn ${lm.left}/${lm.total}${lm.rank ? ` · +${Math.round(lm.rank * NEST_TIER_BONUS * 100)}%` : ''}`
                  : '';
          if (sub) text(g, sub, cx, cy + Math.max(6 * u, r) + 11 * u, dead ? '#b8b8b8' : '#ffb0a0', 10 * u, 700);
        } else {
          g.fillStyle = dead ? '#4a4a4a' : lm.lord ? '#ffd24a' : '#2a0606';
          g.beginPath();
          g.arc(cx, cy, Math.max(1.2 * u, r * 0.35), 0, Math.PI * 2);
          g.fill();
        }
      } else {
        const s = (full ? 24 : 13) * u;
        g.fillStyle = lm.active ? 'rgba(255,120,60,0.35)' : 'rgba(150,150,150,0.3)';
        g.beginPath();
        g.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
        g.fill();
        emoji(g, lm.active ? '👹' : '💤', cx, cy, s);
        if (full) text(g, lm.name, cx, cy + s * 0.5 + 12 * u, lm.active ? '#ffd27a' : '#c8c8c8', 11 * u, 700);
      }
    }

    // Houses: fence disc tinted by biome, house glyph; own house highlighted.
    const labels: { x: number; y: number; t: string; sub: string; color: string }[] = [];
    for (const b of world.cores.values()) {
      const own = b.owner === sc.username;
      const cx = X(b.x + 0.5);
      const cy = Y(b.y + 0.5);
      const tint = b.biome ? BIOME_TINT[b.biome] : '#d8d0c0';
      const R = Math.max(2.5 * u, fenceRadius(b.level ?? 1) * k);
      g.globalAlpha = 0.32;
      g.fillStyle = tint;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.lineWidth = (own ? 3.2 : 2.6) * u;
      g.stroke();
      g.strokeStyle = b.hp <= 0 ? '#ff5a4a' : own ? OWN_HOUSE : tint;
      g.lineWidth = (own ? 1.6 : 1.2) * u;
      g.stroke();
      if (own) {
        const p = (now % 1600) / 1600;
        g.strokeStyle = `rgba(255,210,74,${(0.8 * (1 - p)).toFixed(3)})`;
        g.lineWidth = 1.5 * u;
        g.beginPath();
        g.arc(cx, cy, R + (2 + p * (full ? 12 : 7)) * u, 0, Math.PI * 2);
        g.stroke();
      }
      const s = (full ? (own ? 16 : 14) : own ? 11 : 9) * u;
      houseGlyph(g, cx, cy, s, own ? OWN_HOUSE : tint, b.hp <= 0 ? '#ff3a2a' : 'rgba(20,14,8,0.9)', u);
      if (full) {
        if (b.biome) emoji(g, BIOMES[b.biome].icon, cx + s * 0.95, cy - s * 0.55, 13 * u);
        const town = !own && !!sc.townId && b.town === sc.townId;
        labels.push({
          x: cx,
          y: Math.max(cy + s * 0.55, cy + R) + 13 * u,
          t: own ? 'Nhà của bạn' : sc.nameOf(b.owner),
          sub: `Cấp ${b.level ?? 1}${b.hp <= 0 ? ' · rào vỡ!' : ''}`,
          color: own ? '#ffe9a8' : town ? '#9be08a' : '#f1eadb',
        });
      }
    }

    // Treasures discovered this session.
    for (const t of this.treasures.known.values()) {
      const cx = X(t.x + 0.5);
      const cy = Y(t.y + 0.5);
      if (full) {
        g.fillStyle = 'rgba(0,0,0,0.5)';
        g.strokeStyle = TIER_COLOR[t.tier];
        g.lineWidth = 1.5 * u;
        g.beginPath();
        g.arc(cx, cy, 10 * u, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        emoji(g, TREASURES[t.tier].icon, cx, cy, 19 * u);
      } else {
        chestGlyph(g, cx, cy, 5 * u, TIER_COLOR[t.tier], u);
      }
    }

    // Other players (latest snapshot), then yourself on top.
    for (const p of sc.players.values()) {
      const cx = X(p.x);
      const cy = Y(p.y);
      const r = (full ? 4.2 : 2.6) * u;
      g.fillStyle = p.state.dead ? '#8a8a8a' : nameColor(p.state.name);
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.lineWidth = 1 * u;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (full) {
        text(g, p.state.nick || p.state.name, cx + r + 3 * u, cy + 4 * u, '#ffffff', 11 * u, 600, 'left');
      }
    }
    for (const l of labels) {
      text(g, l.t, l.x, l.y, l.color, 12 * u, 700);
      text(g, l.sub, l.x, l.y + 12 * u, '#cfc6b2', 10 * u, 600);
    }
    selfArrow(g, X(sc.self.x), Y(sc.self.y), sc.self.a, (full ? 10 : 6.5) * u, u, now, sc.self.state.dead);

    // Frame.
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 2 * u;
    g.strokeRect(ox + u, oy + u, world.w * k - 2 * u, world.h * k - 2 * u);
  }
}

/** Full map (M). Lives in the game's panels record, so Esc / closePanels() closes it. */
export class MapPanel extends Panel {
  readonly canvas: HTMLCanvasElement = el('canvas', { class: 'fullmap-canvas' });
  private readonly info = el('div', { class: 'map-info' });
  private infoText = '';

  constructor(
    onClose: () => void,
    private readonly redraw: () => void,
  ) {
    super('🗺️ Bản đồ thế giới', 'panel-map', onClose);
    this.body.append(el('div', { class: 'fullmap-wrap' }, [this.canvas, this.info]), legend());
  }

  override refresh(force = false): void {
    if (force) this.redraw();
  }

  setInfo(t: string): void {
    if (t === this.infoText) return;
    this.infoText = t;
    this.info.textContent = t;
  }
}

// ---------------------------------------------------------------- legend

function legend(): HTMLElement {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const icon = (draw: (g: G, c: number, u: number) => void): HTMLElement => {
    const c = el('canvas', { class: 'legend-ico' });
    c.width = c.height = Math.round(20 * dpr);
    const g = c.getContext('2d');
    if (g) {
      g.lineJoin = 'round';
      draw(g, 10 * dpr, dpr);
    }
    return c;
  };
  const emo = (e: string) => el('span', { class: 'legend-ico legend-emoji', text: e });
  const row = (ico: HTMLElement, label: string, sub?: string) =>
    el('div', { class: 'legend-row' }, [ico, el('div', {}, [el('div', { text: label }), sub ? el('div', { class: 'legend-sub', text: sub }) : null])]);
  const swatch = (rgb: RGB) => {
    const s = el('span', { class: 'legend-ico legend-sw' });
    s.style.background = `rgb(${rgb.join(',')})`;
    return s;
  };
  const root = el('div', { class: 'map-legend' }, [
    el('h4', { text: 'Chú thích' }),
    row(
      icon((g, c, u) => selfArrow(g, c, c, -Math.PI / 4, 7 * u, u, 0, false)),
      'Bạn',
    ),
    row(
      icon((g, c, u) => {
        g.fillStyle = nameColor('demo');
        g.strokeStyle = 'rgba(0,0,0,0.85)';
        g.lineWidth = u;
        g.beginPath();
        g.arc(c, c, 4.2 * u, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }),
      'Người chơi khác',
      'chỉ thấy khi ở gần',
    ),
    row(
      icon((g, c, u) => houseGlyph(g, c, c + 2 * u, 15 * u, OWN_HOUSE, 'rgba(20,14,8,0.9)', u)),
      'Nhà của bạn',
    ),
  ]);
  for (const id of Object.keys(BIOMES) as BiomeId[]) {
    const b = BIOMES[id];
    root.append(
      row(
        icon((g, c, u) => {
          g.globalAlpha = 0.32;
          g.fillStyle = BIOME_TINT[id];
          g.beginPath();
          g.arc(c, c, 9 * u, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = BIOME_TINT[id];
          g.lineWidth = u;
          g.stroke();
          houseGlyph(g, c, c + 1.5 * u, 11 * u, BIOME_TINT[id], 'rgba(20,14,8,0.9)', u);
        }),
        `${b.icon} Nhà vùng ${b.name}`,
        b.desc,
      ),
    );
  }
  root.append(
    row(
      icon((g, c, u) => {
        g.fillStyle = NEST_FILL;
        g.strokeStyle = NEST_STROKE;
        g.lineWidth = 1.2 * u;
        g.beginPath();
        g.arc(c, c, 8 * u, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }),
      '☠️ Ổ quái',
      'quái canh cố định; giết hết thì Chúa ổ 👑 ra, hạ nó là diệt ổ',
    ),
    row(
      icon((g, c, u) => {
        g.fillStyle = NEST_DEAD_FILL;
        g.strokeStyle = NEST_DEAD_STROKE;
        g.lineWidth = 1.2 * u;
        g.beginPath();
        g.arc(c, c, 8 * u, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }),
      'Ổ quái đã bị diệt',
      `sáng hôm sau mọc lại, mạnh hơn ${Math.round(NEST_TIER_BONUS * 100)}%`,
    ),
    row(emo('👹'), 'Hang boss', '💤 = boss đã bị hạ'),
    row(emo('🧰'), 'Rương báu đã thấy', `${TREASURES.common.icon} ${TREASURES.common.name} · ${TREASURES.rare.icon} ${TREASURES.rare.name} · ${TREASURES.epic.icon} ${TREASURES.epic.name}`),
    row(
      icon((g, c, u) => {
        g.setLineDash([3 * u, 2 * u]);
        g.strokeStyle = 'rgba(255,80,64,0.95)';
        g.lineWidth = 1.6 * u;
        g.beginPath();
        g.arc(c, c, 7.5 * u, 0, Math.PI * 2);
        g.stroke();
      }),
      `Vùng an toàn ngày 1–${EARLY_DAYS}`,
      'ra ngoài vòng đỏ là bị quái săn; chạy vào trong là chúng bỏ đi',
    ),
    el('h4', { text: 'Địa hình' }),
    el('div', { class: 'legend-terrain' }, [
      el('span', {}, [swatch(MAP_COLORS[Terrain.Grass]), 'Cỏ']),
      el('span', {}, [swatch(MAP_COLORS[Terrain.Forest]), 'Rừng']),
      el('span', {}, [swatch(MAP_COLORS[Terrain.Rocky]), 'Núi đá']),
      el('span', {}, [swatch(MAP_COLORS[Terrain.Sand]), 'Cát']),
      el('span', {}, [swatch(MAP_COLORS[Terrain.Water]), 'Nước']),
    ]),
    el('div', { class: 'legend-sub legend-foot', text: 'M hoặc Esc để đóng' }),
  );
  return root;
}

// ---------------------------------------------------------------- drawing helpers (device px)

function emoji(g: G, ch: string, x: number, y: number, size: number): void {
  g.drawImage(emojiSprite(ch), x - size / 2, y - size / 2, size, size);
}

function text(g: G, t: string, x: number, y: number, color: string, size: number, weight: number, align: CanvasTextAlign = 'center'): void {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textBaseline = 'alphabetic';
  g.textAlign = align;
  g.lineWidth = size * 0.28;
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.strokeText(t, x, y);
  g.fillStyle = color;
  g.fillText(t, x, y);
}

/** Little house: square body + roof, centered on (x, y), s = width. */
function houseGlyph(g: G, x: number, y: number, s: number, fill: string, stroke: string, u: number): void {
  const w = s * 0.72;
  g.beginPath();
  g.moveTo(x - w / 2, y + s * 0.38);
  g.lineTo(x - w / 2, y - s * 0.05);
  g.lineTo(x - s * 0.58, y - s * 0.05);
  g.lineTo(x, y - s * 0.55);
  g.lineTo(x + s * 0.58, y - s * 0.05);
  g.lineTo(x + w / 2, y - s * 0.05);
  g.lineTo(x + w / 2, y + s * 0.38);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = stroke;
  g.lineWidth = Math.max(u, s * 0.11);
  g.stroke();
  if (s >= 10 * u) {
    g.fillStyle = 'rgba(40,24,10,0.85)';
    g.fillRect(x - s * 0.09, y + s * 0.1, s * 0.18, s * 0.28);
  }
}

/** Tiny chest for the minimap. */
function chestGlyph(g: G, x: number, y: number, s: number, fill: string, u: number): void {
  g.fillStyle = fill;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = u;
  g.beginPath();
  g.rect(x - s / 2, y - s * 0.35, s, s * 0.7);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - s / 2, y - s * 0.05);
  g.lineTo(x + s / 2, y - s * 0.05);
  g.stroke();
}

/** Own position: white arrow pointing along the facing angle, with a pulse ring. */
function selfArrow(g: G, x: number, y: number, a: number, s: number, u: number, now: number, dead: boolean): void {
  if (now > 0) {
    const p = (now % 1200) / 1200;
    g.strokeStyle = `rgba(255,255,255,${(0.7 * (1 - p)).toFixed(3)})`;
    g.lineWidth = 1.5 * u;
    g.beginPath();
    g.arc(x, y, s * (0.9 + p * 1.2), 0, Math.PI * 2);
    g.stroke();
  }
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const pt = (f: number, side: number): [number, number] => [x + c * f * s - sn * side * s, y + sn * f * s + c * side * s];
  g.beginPath();
  g.moveTo(...pt(1, 0));
  g.lineTo(...pt(-0.7, 0.62));
  g.lineTo(...pt(-0.35, 0));
  g.lineTo(...pt(-0.7, -0.62));
  g.closePath();
  g.fillStyle = dead ? '#9a9a9a' : '#ffffff';
  g.fill();
  g.strokeStyle = '#141414';
  g.lineWidth = 1.4 * u;
  g.stroke();
}

// ---------------------------------------------------------------- terrain base image

/** Terrain at BASE_PX px per tile, same palette as the world (MAP_COLORS), with a little texture. */
function renderTerrain(world: MapScene['world']): HTMLCanvasElement {
  const W = world.w;
  const H = world.h;
  const K = BASE_PX;
  const c = document.createElement('canvas');
  c.width = W * K;
  c.height = H * K;
  const g = c.getContext('2d');
  if (!g) return c;
  const img = g.createImageData(W * K, H * K);
  const d = img.data;
  const ter = world.terrain;
  const water = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || ter[y * W + x] === Terrain.Water;
  const shoreTint: RGB = [150, 200, 228];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = ter[i];
      let rgb: RGB = MAP_COLORS[t] ?? MAP_COLORS[Terrain.Grass];
      let shore = 0;
      if (t === Terrain.Water) {
        let near = 3;
        for (let dy = -2; dy <= 2 && near > 1; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (!water(x + dx, y + dy)) near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
          }
        }
        if (near === 3) rgb = MAP_DEEP_WATER;
        else if (near === 1) shore = 0.22;
        else shore = 0.08;
      }
      const f0 = 0.95 + world.hash[i] * 0.1;
      for (let py = 0; py < K; py++) {
        for (let px = 0; px < K; px++) {
          const n = tileHash(x * K + px, y * K + py);
          let f = f0;
          if (t === Terrain.Forest) f *= n < 0.3 ? 0.8 : 0.93 + n * 0.12;
          else if (t === Terrain.Rocky) f *= n > 0.9 ? 1.2 : n < 0.15 ? 0.84 : 0.96 + n * 0.06;
          else if (t === Terrain.Water) f *= 0.98 + n * 0.04;
          else f *= 0.97 + n * 0.06;
          let r = rgb[0] * f;
          let gg = rgb[1] * f;
          let b = rgb[2] * f;
          if (shore) {
            r += (shoreTint[0] - r) * shore;
            gg += (shoreTint[1] - gg) * shore;
            b += (shoreTint[2] - b) * shore;
          }
          const o = ((y * K + py) * W * K + x * K + px) * 4;
          d[o] = r;
          d[o + 1] = gg;
          d[o + 2] = b;
          d[o + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

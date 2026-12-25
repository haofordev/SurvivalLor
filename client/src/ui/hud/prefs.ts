/**
 * HUD preferences (HUD redesign 2026-12-22): saved in localStorage per username (`wso_hud_<username>`), with a reset to
 * the defaults. `hudPrefs` is the live object: the canvas (fx.ts damage numbers, render.ts enemy plates) reads it every
 * frame, the HUD listens with onHudPrefs.
 */

export type MinimapSize = 'small' | 'medium' | 'large';
/** World news (system chat lines): one short line next to 📢, only the 📢 button, or every line in the chat. */
export type NewsMode = 'compact' | 'off' | 'full';
export const NEWS_MODES: { v: NewsMode; label: string }[] = [
  { v: 'off', label: 'Ẩn' },
  { v: 'compact', label: 'Thu gọn' },
  { v: 'full', label: 'Hiện hết' },
];

export type VfxQuality = 'low' | 'medium' | 'high';
export const VFX_QUALITIES: { v: VfxQuality; label: string }[] = [
  { v: 'low', label: 'Thấp' },
  { v: 'medium', label: 'Vừa' },
  { v: 'high', label: 'Cao' },
];

export interface HudPrefs {
  /** HUD scale, 0.8 … 1.3. */
  scale: number;
  /** Background opacity of HUD cards, 0.4 … 1. */
  opacity: number;
  minimap: MinimapSize;
  /** Minimap folded to a small button. */
  minimapCollapsed: boolean;
  questTracker: boolean;
  /** Quest tracker folded to one line (the default). */
  questExpanded: boolean;
  /** Party frames (party.ts). */
  party: boolean;
  survival: boolean;
  /** Hunger, thirst, rest as full bars (false: small meters that grow when low). */
  survivalExpanded: boolean;
  notifications: boolean;
  news: NewsMode;
  damageNumbers: boolean;
  enemyBars: boolean;
  /** Pinned quick-access icons next to the menu button. */
  quickPins: boolean;
  /** Menu entries pinned next to the menu button (QuickMenu ids). */
  pins: string[];
  /** Particles and marks of spells; warnings, flights and impacts are drawn at every level. */
  vfx: VfxQuality;
  /** Characters rendered from 3D models where there is one (art/figure.ts); off: all drawn by code. */
  figures: boolean;
  /** Combat and gathering sounds, 0 (off) … 1. */
  volume: number;
  /** Clean mode: only health, the action bar and critical warnings. */
  minimal: boolean;
}

export const HUD_DEFAULTS: Readonly<HudPrefs> = Object.freeze({
  scale: 1,
  opacity: 0.78,
  minimap: 'medium',
  minimapCollapsed: false,
  questTracker: true,
  questExpanded: false,
  party: true,
  survival: true,
  survivalExpanded: false,
  notifications: true,
  news: 'compact',
  damageNumbers: true,
  enemyBars: true,
  quickPins: true,
  pins: ['inventory', 'character', 'skills'],
  volume: 0.5,
  vfx: 'high',
  figures: false,
  minimal: false,
}) as HudPrefs;

/** The live preferences (defaults until loadHudPrefs). */
export const hudPrefs: HudPrefs = { ...HUD_DEFAULTS, pins: [...HUD_DEFAULTS.pins] };

const listeners = new Set<(p: HudPrefs) => void>();
let key = '';

function clamp(v: unknown, lo: number, hi: number, d: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d;
  return Math.max(lo, Math.min(hi, n));
}

function sanitize(raw: Partial<HudPrefs>): HudPrefs {
  const d = HUD_DEFAULTS;
  const bool = (k: keyof HudPrefs): boolean => (typeof raw[k] === 'boolean' ? (raw[k] as boolean) : (d[k] as boolean));
  return {
    scale: clamp(raw.scale, 0.8, 1.3, d.scale),
    opacity: clamp(raw.opacity, 0.4, 1, d.opacity),
    minimap: raw.minimap === 'small' || raw.minimap === 'large' || raw.minimap === 'medium' ? raw.minimap : d.minimap,
    vfx: raw.vfx === 'low' || raw.vfx === 'medium' ? raw.vfx : d.vfx,
    minimapCollapsed: bool('minimapCollapsed'),
    questTracker: bool('questTracker'),
    questExpanded: bool('questExpanded'),
    party: bool('party'),
    survival: bool('survival'),
    survivalExpanded: bool('survivalExpanded'),
    notifications: bool('notifications'),
    news: NEWS_MODES.some((m) => m.v === raw.news) ? raw.news! : d.news,
    damageNumbers: bool('damageNumbers'),
    enemyBars: bool('enemyBars'),
    quickPins: bool('quickPins'),
    pins: Array.isArray(raw.pins) ? raw.pins.filter((p): p is string => typeof p === 'string').slice(0, 6) : [...d.pins],
    volume: clamp(raw.volume, 0, 1, d.volume),
    minimal: bool('minimal'),
    figures: bool('figures'),
  };
}

/** Loads the preferences of `username` (called when the game view is built). */
export function loadHudPrefs(username: string): HudPrefs {
  key = `wso_hud_${username}`;
  let raw: Partial<HudPrefs> = {};
  try {
    const s = localStorage.getItem(key);
    if (s) raw = JSON.parse(s) as Partial<HudPrefs>;
  } catch {
    raw = {};
  }
  Object.assign(hudPrefs, sanitize(raw));
  emit();
  return hudPrefs;
}

function save(): void {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(hudPrefs));
  } catch {
    // storage unavailable: the preference lasts for this session
  }
}

function emit(): void {
  for (const fn of listeners) fn(hudPrefs);
}

export function setHudPref<K extends keyof HudPrefs>(k: K, v: HudPrefs[K]): void {
  hudPrefs[k] = v;
  Object.assign(hudPrefs, sanitize(hudPrefs));
  save();
  emit();
}

export function resetHudPrefs(): void {
  Object.assign(hudPrefs, { ...HUD_DEFAULTS, pins: [...HUD_DEFAULTS.pins] });
  save();
  emit();
}

/** Calls fn now and on every change; returns the unsubscribe. */
export function onHudPrefs(fn: (p: HudPrefs) => void): () => void {
  listeners.add(fn);
  fn(hudPrefs);
  return () => listeners.delete(fn);
}

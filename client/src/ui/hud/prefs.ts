/**
 * HUD preferences (HUD redesign 2026-12-22): saved in localStorage per username (`wso_hud_<username>`), with a reset to
 * the defaults. `hudPrefs` is the live object: the canvas (fx.ts damage numbers, render.ts enemy plates) reads it every
 * frame, the HUD listens with onHudPrefs.
 */

export type MinimapSize = 'small' | 'medium' | 'large';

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
  damageNumbers: boolean;
  enemyBars: boolean;
  /** Pinned quick-access icons next to the menu button. */
  quickPins: boolean;
  /** Menu entries pinned next to the menu button (QuickMenu ids). */
  pins: string[];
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
  damageNumbers: true,
  enemyBars: true,
  quickPins: true,
  pins: ['inventory', 'character', 'skills'],
  volume: 0.5,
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
    minimapCollapsed: bool('minimapCollapsed'),
    questTracker: bool('questTracker'),
    questExpanded: bool('questExpanded'),
    party: bool('party'),
    survival: bool('survival'),
    survivalExpanded: bool('survivalExpanded'),
    notifications: bool('notifications'),
    damageNumbers: bool('damageNumbers'),
    enemyBars: bool('enemyBars'),
    quickPins: bool('quickPins'),
    pins: Array.isArray(raw.pins) ? raw.pins.filter((p): p is string => typeof p === 'string').slice(0, 6) : [...d.pins],
    volume: clamp(raw.volume, 0, 1, d.volume),
    minimal: bool('minimal'),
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

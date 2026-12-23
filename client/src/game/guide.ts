/**
 * The place the player is being led to (📍 arrow at the screen edge, map card button): set when a scout or an Old map tells
 * of one, or from the map. Kept in localStorage per player, so it survives doors, reconnects and reloads. Dropped on arrival, and when the
 * place is not on the player's map any more (new world, new life).
 */
import type { MapLocation } from '../../../shared/index';

export interface Guide {
  id: string;
  name: string;
  x: number;
  y: number;
  r: number;
}

let key = '';
let guide: Guide | null = null;

export function loadGuide(username: string): void {
  key = `wso_guide_${username}`;
  guide = null;
  try {
    guide = JSON.parse(localStorage.getItem(key) ?? 'null') as Guide | null;
  } catch {
    // no saved guide
  }
}

export function currentGuide(): Guide | null {
  return guide;
}

export function setGuide(l: Pick<MapLocation, 'id' | 'name' | 'x' | 'y' | 'r'> | null): void {
  guide = l && { id: l.id, name: l.name, x: l.x, y: l.y, r: l.r };
  try {
    if (guide) localStorage.setItem(key, JSON.stringify(guide));
    else localStorage.removeItem(key);
  } catch {
    // storage unavailable: the arrow lasts for this session
  }
}

/** Every frame in the open world: drops a finished or unknown guide; true on arrival. */
export function checkGuide(x: number, y: number, known: ReadonlyMap<string, MapLocation>): boolean {
  if (!guide) return false;
  const l = known.get(guide.id);
  if (!l || l.x !== guide.x || l.y !== guide.y) {
    setGuide(null);
    return false;
  }
  if (Math.hypot(guide.x + 0.5 - x, guide.y + 0.5 - y) > guide.r + 3) return false;
  setGuide(null);
  return true;
}

/**
 * Zone awareness of the own player (rework phase 5, shared/zones.ts): the zone banner when crossing into a new zone,
 * the HUD hazard chip (HAZARDS, wards from SelfState.wards) and whether the Shadowlands darkness applies
 * (no ward_light and no light held). The renderer reads `scene` (Scene.zone).
 */
import { DARK_SIGHT, HAZARDS, ITEMS, LAYERS, ZONES, WARD_SEC, layerOfZone, repRank } from '../../../shared/index';
import type { ItemId, SelfState, ZoneId } from '../../../shared/index';
import { showBanner } from '../ui/banner';
import type { HazardView } from '../ui/hud';
import { factionLabel, factionOf, repOf } from './civ';
import { zoneOfTile } from './zonePalette';

/** What the renderer needs about zones (Scene.zone). */
export interface ZoneScene {
  /** Own level: zone gates glow teal when it passes, red when not. */
  readonly level: number;
  /** Zones whose waystone is attuned. */
  readonly attuned: ReadonlySet<ZoneId>;
  /** In the Shadowlands without a light: night darkness all day, DARK_SIGHT tiles of sight. */
  readonly dark: boolean;
}

/** Stay this long in a new zone before its banner shows (no flicker at a gate). */
const SETTLE_MS = 700;
/** The same zone does not announce itself again within this time. */
const REPEAT_MS = 30_000;

export class ZoneTracker implements ZoneScene {
  level = 1;
  attuned: ReadonlySet<ZoneId> = new Set();
  dark = false;
  /** The zone the player stands in (start on dungeon / small maps). */
  zone: ZoneId = 'start';
  private pending: ZoneId | null = null;
  private pendingAt = 0;
  private announced: ZoneId | null = null;
  private readonly lastShown = new Map<ZoneId, number>();
  private attunedSig = '';
  private wardsAt = 0;
  private wards: SelfState['wards'] = {};

  constructor(private readonly zoned: boolean) {}

  /** On every snapshot. */
  onSelf(me: SelfState, now: number): void {
    this.level = me.level;
    const att = me.waystones ?? [];
    const sig = att.join(',');
    if (sig !== this.attunedSig) {
      this.attunedSig = sig;
      this.attuned = new Set(att);
    }
    this.wards = me.wards ?? {};
    this.wardsAt = now;
  }

  /** Seconds left of the ward against hazard `kind`, counted down locally since the snapshot. */
  wardLeft(kind: string, now: number): number {
    const s = (this.wards as Record<string, number | undefined>)[kind] ?? 0;
    return Math.max(0, s - (now - this.wardsAt) / 1000);
  }

  /** Every frame: zone under (x, y), banner, darkness. heldItem: the selected hotbar item (a held light). */
  update(world: { w: number; h: number }, x: number, y: number, heldItem: ItemId | null, now: number, initial = false): void {
    if (!this.zoned) return;
    const z = zoneOfTile(world, Math.floor(x), Math.floor(y));
    if (initial) {
      this.zone = z;
      this.announced = z;
      if (z !== 'start') this.announce(z, now);
    } else if (z !== this.zone) {
      this.zone = z;
      this.pending = z;
      this.pendingAt = now;
    }
    if (this.pending && this.pending === this.zone && now - this.pendingAt >= SETTLE_MS) {
      const p = this.pending;
      this.pending = null;
      if (p !== this.announced) {
        this.announced = p;
        if ((this.lastShown.get(p) ?? -1e9) + REPEAT_MS < now) this.announce(p, now);
      }
    }
    const def = ZONES[this.zone];
    const held = heldItem ? (ITEMS[heldItem] as { light?: number } | undefined) : undefined;
    const lightHeld = !!held?.light || heldItem === ('torch' as ItemId) || heldItem === ('lantern' as ItemId);
    this.dark = def.hazard === 'dark' && this.wardLeft('dark', now) <= 0 && !lightHeld;
  }

  private announce(z: ZoneId, now: number): void {
    this.lastShown.set(z, now);
    const d = ZONES[z];
    const hz = HAZARDS[d.hazard];
    const extra = d.hazard !== 'none' ? `${hz.icon} ${hz.name}: ${hz.desc}` : undefined;
    const gate = d.gate ? ` · cổng cấp ${d.gate}` : '';
    const layer = layerOfZone(z);
    const f = factionOf(z);
    const under = layer !== 'surface' ? `${LAYERS[layer].icon} ${LAYERS[layer].name} · ` : '';
    const people = f ? `\n${factionLabel(f)} · ${repRank(repOf(f)).icon} ${repRank(repOf(f)).name}` : '';
    showBanner('info', `${d.icon} ${d.name}`, `${under}Cấp ${d.min}–${d.max}${gate}${people}`, { cls: 'banner-zone', color: d.color, extra });
  }

  /** HUD chip for the zone's hazard (null: no hazard here). */
  hazardView(now: number): HazardView | null {
    if (!this.zoned) return null;
    const d = ZONES[this.zone];
    if (d.hazard === 'none') return null;
    const hz = HAZARDS[d.hazard];
    const ward = hz.ward ? ITEMS[hz.ward] : null;
    const left = this.wardLeft(d.hazard, now);
    const lines = [hz.desc, `Vùng ${d.icon} ${d.name}, cấp ${d.min}–${d.max}.`];
    if (ward) lines.push(left > 0 ? `${ward.icon ?? '🧪'} ${ward.name ?? ''} còn ${clock(left)} (mỗi bình ${Math.round(WARD_SEC / 60)} phút).` : `Chặn bằng ${ward.icon ?? '🧪'} ${ward.name ?? hz.ward}: làm ở ⚗️ Phòng giả kim hoặc mua ở tiền đồn của vùng.`);
    if (d.hazard === 'dark') lines.push(`Không có ánh sáng thì chỉ thấy ${DARK_SIGHT} ô quanh mình. Đuốc, lửa trại cũng soi sáng.`);
    if (left > 0) return { icon: hz.icon, text: `${hz.name} · 🛡️ ${clock(left)}`, state: 'warded', tip: { title: `${hz.icon} ${hz.name}`, lines, color: '#8ae0b8' } };
    if (!ward) return { icon: hz.icon, text: hz.name, state: 'info', tip: { title: `${hz.icon} ${hz.name}`, lines } };
    return { icon: hz.icon, text: `${hz.name} · chưa có thuốc`, state: 'danger', tip: { title: `${hz.icon} ${hz.name}`, lines, color: '#ff8a7a' } };
  }
}

function clock(sec: number): string {
  const s = Math.ceil(sec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

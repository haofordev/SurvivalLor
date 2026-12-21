/**
 * Gear (trang bị, shared/gear.ts): wearing, taking off and upgrading worn pieces. Usable anywhere, dungeons
 * included, except upgrading (near an own / town workbench or a smith NPC: buildings.ts canUpgradeHere; not in dungeons).
 * Effects (công on hits, thủ on damage taken) are applied once each in the shared pipeline (shared/combat.ts), through
 * playerHit and damagePlayer in combat.ts.
 */
import { GEAR_PART_INFO, INV_SIZE, ITEMS, copyEqState, isTwoHanded, itemLabel, itemLevelReq, slotLevel, type Slot } from '../../shared/index';
import type { Game, Session } from './game';
import { refreshGear, type Player } from './players';
import { upgradeItem } from './shop';
import { hasKey, isInt } from './util';

type Msg = Record<string, unknown>;

/** C2S equip {slot}: wear the gear piece of an inventory slot; the piece worn there before takes its place. */
export function handleEquip(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || !isInt(m.slot) || m.slot < 0 || m.slot >= INV_SIZE) return;
  const it = p.inv[m.slot];
  if (!it) return;
  const g = ITEMS[it.item].gear;
  if (!g) {
    game.toast(s, 'Không phải trang bị', 'error');
    return;
  }
  const need = itemLevelReq(it.item);
  if (p.level < need) {
    game.toast(s, `Cần cấp ${need} để mặc ${ITEMS[it.item].icon} ${ITEMS[it.item].name} (bạn đang cấp ${p.level})`, 'error');
    return;
  }
  const prev = p.equip[g.part];
  const worn: Slot = { item: it.item, qty: 1 };
  const lvl = slotLevel(it);
  if (lvl > 0) worn.lvl = lvl;
  // Rarity and affixes go with the piece (RPG overhaul 2026-12-18).
  if (it.rar) worn.rar = it.rar;
  if (it.aff?.length) worn.aff = it.aff.map((a) => ({ ...a }));
  copyEqState(worn, it); // quality and durability (2026-12-21)
  if (it.qty > 1) {
    // Gear never stacks (maxStack 1); a stack from an old save only gives one piece away.
    const free = p.inv.findIndex((x) => !x);
    if (prev && free < 0) {
      game.toast(s, 'Túi đồ đã đầy', 'error');
      return;
    }
    it.qty -= 1;
    if (prev) p.inv[free] = prev;
  } else {
    p.inv[m.slot] = prev ?? null;
  }
  p.equip[g.part] = worn;
  refreshGear(p);
  game.toast(s, `Đã trang bị ${ITEMS[worn.item].icon} ${itemLabel(worn.item, lvl)} (${GEAR_PART_INFO[g.part].name})`);
  if (g.part === 'offhand' && isTwoHanded(p.inv[p.sel])) game.toast(s, 'Khiên không có tác dụng khi cầm vũ khí hai tay');
}

/** C2S unequip {part}: take the worn piece off into the first free inventory slot. */
export function handleUnequip(game: Game, s: Session, p: Player, m: Msg): void {
  if (!hasKey(GEAR_PART_INFO, m.part)) return;
  const part = m.part;
  const worn = p.equip[part];
  if (!worn) return;
  const free = p.inv.findIndex((x) => !x);
  if (free < 0) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  p.inv[free] = worn;
  delete p.equip[part];
  refreshGear(p);
  game.toast(s, `Đã tháo ${ITEMS[worn.item].icon} ${itemLabel(worn.item, slotLevel(worn))}`);
}

/** C2S gearUpgrade {part}: upgrade the worn piece one level (same rules as itemUpgrade). */
export function handleGearUpgrade(game: Game, s: Session, p: Player, m: Msg): void {
  if (!hasKey(GEAR_PART_INFO, m.part)) return;
  const worn = p.equip[m.part];
  if (!worn) {
    game.toast(s, `Chưa mặc gì ở ô ${GEAR_PART_INFO[m.part].name}`, 'error');
    return;
  }
  if (upgradeItem(game, s, p, worn)) refreshGear(p);
}

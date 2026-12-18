/** House (nhà) panel: armor, fence, storage, turret; upgrade, reinforce (gia cố), repair (sửa), open storage. */
import {
  BIOMES,
  CORE_LEVELS,
  MAX_CORE_LEVEL,
  REINFORCE_ARMOR,
  adjustedHouseCost,
  canAfford,
  coreLevelDef,
  countItem,
  houseMaxArmor,
  maxReinforce,
  reinforceCost,
  repairWoodFor,
} from '../../../shared/index';
import type { BuildingState, Inventory, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { costChips, invCountsSig } from './items';
import { Panel } from './panel';

export interface HouseDeps {
  getInv(): Inventory;
  getEffects(): TalentEffects;
  /** Own house (null before the server placed it). */
  getHouse(): BuildingState | null;
  /** Inside the fence or within INTERACT_RANGE: actions allowed. */
  inReach(): boolean;
  upgrade(): void;
  reinforce(): void;
  repair(): void;
  openStorage(): void;
  /** Sleep at home (C2S sleep; survival 2026-12-18). */
  sleep?(): void;
  sleeping?(): boolean;
}

const TIER_ICON = ['', '⛺', '🛖', '🏠', '🏘️', '🏰'];

export function houseIcon(level: number): string {
  if (level <= 1) return TIER_ICON[1];
  if (level <= 3) return TIER_ICON[2];
  if (level <= 4) return TIER_ICON[3];
  if (level <= 6) return TIER_ICON[4];
  return TIER_ICON[5];
}

function turretText(level: number, eff: TalentEffects): string {
  const d = coreLevelDef(level);
  if (!d.turret) return 'Chưa có (từ cấp 4)';
  const dmg = Math.round(d.turret.damage * eff.turretDamageMult * 10) / 10;
  return `${dmg} sát thương / ${d.turret.cooldown}s · tầm ${d.claimRadius + 2} ô`;
}

function stat(label: string, value: string, next?: string): HTMLElement {
  return el('div', { class: 'house-stat' }, [
    el('span', { class: 'muted', text: label }),
    el('b', { text: value }),
    next ? el('span', { class: 'house-next', text: `→ ${next}` }) : null,
  ]);
}

export class HousePanel extends Panel {
  private readonly content = el('div', { class: 'house-content' });
  private sig = '';

  constructor(
    private readonly deps: HouseDeps,
    onClose: () => void,
  ) {
    super('🏠 Nhà của bạn', 'panel-house', onClose);
    this.body.append(this.content);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const h = this.deps.getHouse();
    const inv = this.deps.getInv();
    const eff = this.deps.getEffects();
    const reach = this.deps.inReach();
    const sig = `${h ? `${h.id}|${h.level}|${h.hp}|${h.maxHp}|${h.reinforce}|${h.biome}` : '-'}|${reach}|${invCountsSig(inv)}|${eff.houseCostMult}|${eff.repairPerWood}|${eff.turretDamageMult}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (!h) {
      this.content.replaceChildren(el('div', { class: 'muted', text: 'Máy chủ đang dựng nhà cho bạn…' }));
      return;
    }
    this.content.replaceChildren(...this.render(h, inv, eff, reach));
  }

  private render(h: BuildingState, inv: Inventory, eff: TalentEffects, reach: boolean): Node[] {
    const level = h.level ?? 1;
    const def = coreLevelDef(level);
    const reinforce = h.reinforce ?? 0;
    const maxArmor = h.maxHp || houseMaxArmor(level, reinforce);
    const broken = h.hp <= 0;
    const ratio = Math.max(0, Math.min(1, h.hp / Math.max(1, maxArmor)));
    const out: (Node | null)[] = [];

    // --- header: name, level, storage button
    const fill = el('div', { class: 'armor-fill' });
    fill.style.width = `${ratio * 100}%`;
    const sBtn = el('button', { class: 'btn btn-small', text: `📦 Kho đồ (${def.storage} ô)`, title: 'Cất đồ vào nhà; người cùng thành cũng mở được', onclick: () => this.deps.openStorage() });
    sBtn.disabled = !reach;
    out.push(
      el('div', { class: 'house-head' }, [
        el('div', { class: 'house-icon', text: houseIcon(level) }),
        el('div', { class: 'house-title' }, [
          el('div', { class: 'house-name', text: def.name }),
          el('div', { class: 'muted', text: `Cấp ${level}/${MAX_CORE_LEVEL} · tại (${h.x}, ${h.y})` }),
        ]),
        el('span', { class: 'spacer' }),
        sBtn,
      ]),
      h.biome && BIOMES[h.biome]
        ? el('div', { class: `house-biome biome-${h.biome}` }, [
            el('span', { class: 'house-biome-icon', text: BIOMES[h.biome].icon }),
            el('div', {}, [
              el('b', { text: `Vùng ${BIOMES[h.biome].name}` }),
              el('div', { class: 'muted', text: `${BIOMES[h.biome].desc}. Thiếu gì thì đổi ở Chợ (K).` }),
            ]),
          ])
        : null,
      el('div', { class: `armor-bar${broken ? ' broken' : ''}` }, [
        fill,
        el('span', { text: broken ? `🛡 0/${maxArmor} — Hàng rào đã vỡ, quái tràn vào!` : `🛡 Giáp ${Math.ceil(h.hp)}/${maxArmor}` }),
      ]),
      el('div', { class: 'house-stats' }, [
        stat('🪵 Hàng rào', `bán kính ${def.claimRadius} ô`),
        stat('📦 Kho đồ', `${def.storage} ô`),
        stat('🗼 Tháp', turretText(level, eff)),
        stat('🛡 Gia cố', `${reinforce}/${maxReinforce(level)}`),
      ]),
    );
    if (!reach) out.push(el('div', { class: 'hint warn', text: '⚠ Hãy vào trong hàng rào nhà (hoặc đứng cạnh nhà) để nâng cấp, gia cố, sửa và mở kho.' }));
    if (this.deps.sleep) {
      const asleep = this.deps.sleeping?.() ?? false;
      out.push(
        el('div', { class: 'house-section house-sleep' }, [
          el('button', { class: 'btn btn-primary', text: asleep ? '💤 Đang ngủ' : '💤 Ngủ', disabled: !reach || asleep, onclick: () => this.deps.sleep?.() }),
          el('span', { class: 'hint', text: ' Đứng gần nhà (hoặc giường) để ngủ: hồi tỉnh táo, hồi máu nhanh. Mọi người cùng ngủ thì đêm trôi nhanh (trừ trăng máu).' }),
        ]),
      );
    }

    // --- repair
    const missing = Math.max(0, maxArmor - h.hp);
    const woodNeed = repairWoodFor(missing, eff);
    const woodHave = countItem(inv, 'wood');
    const repair = el('button', { class: 'btn btn-primary' });
    let repairNote = '';
    if (missing <= 0) {
      repair.textContent = '🔧 Giáp đang đầy';
      repair.disabled = true;
    } else if (woodHave <= 0) {
      repair.textContent = `🔧 Sửa (cần ${woodNeed} gỗ)`;
      repair.disabled = true;
      repairNote = 'Bạn không có gỗ. Chặt cây để lấy gỗ.';
    } else if (woodHave < woodNeed) {
      const restored = Math.min(missing, Math.floor(woodHave * eff.repairPerWood));
      const used = repairWoodFor(restored, eff);
      repair.textContent = `🔧 Sửa một phần (+${restored} giáp, ${used} gỗ)`;
      repair.disabled = !reach || restored <= 0;
      repairNote = `Sửa đầy cần ${woodNeed} gỗ, bạn có ${woodHave}.`;
    } else {
      repair.textContent = `🔧 Sửa (dùng ${woodNeed} gỗ)`;
      repair.disabled = !reach;
    }
    repair.addEventListener('click', () => this.deps.repair());
    const repairBox = el('div', { class: 'house-section' }, [
      el('div', { class: 'section-title', text: '🔧 Sửa nhà' }),
      el('div', { class: 'muted', text: missing > 0 ? `Thiếu ${Math.ceil(missing)} giáp · 1 gỗ hồi ${eff.repairPerWood} giáp · phím R` : 'Nhà còn nguyên giáp.' }),
      el('div', { class: 'row' }, [repair]),
      repairNote ? el('div', { class: 'hint warn', text: repairNote }) : null,
    ]);

    // --- reinforce
    const maxR = maxReinforce(level);
    const rCost = adjustedHouseCost(reinforceCost(reinforce), eff);
    const rBtn = el('button', { class: 'btn', text: `🛡 Gia cố (+${REINFORCE_ARMOR} giáp tối đa)`, onclick: () => this.deps.reinforce() });
    rBtn.disabled = reinforce >= maxR || !canAfford(inv, rCost) || !reach;
    const reinforceBox = el('div', { class: 'house-section' }, [
      el('div', { class: 'section-title', text: `🛡 Gia cố ${reinforce}/${maxR}` }),
      reinforce >= maxR
        ? el('div', { class: 'muted', text: 'Đã gia cố tối đa cho cấp này. Nâng cấp nhà để gia cố thêm.' })
        : el('div', { class: 'row' }, [el('span', { class: 'muted', text: 'Chi phí:' }), costChips(rCost, inv)]),
      el('div', { class: 'row' }, [rBtn]),
    ]);
    out.push(el('div', { class: 'house-grid' }, [repairBox, reinforceBox]));

    // --- upgrade
    if (level < MAX_CORE_LEVEL) {
      const next = CORE_LEVELS[level];
      const cost = adjustedHouseCost(next.upgradeCost, eff);
      const afford = canAfford(inv, cost);
      const btn = el('button', { class: 'btn btn-primary', text: `⬆ Nâng lên cấp ${next.level}: ${next.name}`, onclick: () => this.deps.upgrade() });
      btn.disabled = !afford || !reach;
      out.push(
        el('div', { class: 'house-section' }, [
          el('div', { class: 'section-title', text: `⬆ Nâng cấp → ${houseIcon(next.level)} ${next.name}` }),
          el('div', { class: 'house-stats' }, [
            stat('🪵 Hàng rào', `${def.claimRadius} ô`, `${next.claimRadius} ô`),
            stat('🛡 Giáp tối đa', `${def.armor}`, `${next.armor} (+gia cố)`),
            stat('📦 Kho đồ', `${def.storage} ô`, `${next.storage} ô`),
            stat('🗼 Tháp', def.turret ? `${def.turret.damage}` : '—', next.turret ? `${Math.round(next.turret.damage * eff.turretDamageMult * 10) / 10} sát thương / ${next.turret.cooldown}s` : '—'),
          ]),
          el('div', { class: 'row' }, [el('span', { class: 'muted', text: 'Chi phí:' }), costChips(cost, inv)]),
          el('div', { class: 'row' }, [btn, el('span', { class: 'hint', text: 'Hồi đầy giáp và mở rộng hàng rào.' })]),
        ]),
      );
    } else {
      out.push(el('div', { class: 'house-max', text: '🏆 Nhà đã đạt cấp tối đa' }));
    }
    return out.filter((n): n is Node => n !== null);
  }
}

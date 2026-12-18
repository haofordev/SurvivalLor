/**
 * Home core panel (Lõi nhà, build mode 2026-12-18, build.ts): storage, sleep, the private claim, and a short how-to.
 * No more fence, armor, levels, upgrade or reinforce.
 */
import { BIOMES, BUILD_LIMIT, HOME_CLAIM_RADIUS, HOME_SLEEP_RANGE, HOME_STORAGE } from '../../../shared/index';
import type { BuildingState, Inventory, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';

export interface HouseDeps {
  getInv(): Inventory;
  getEffects(): TalentEffects;
  /** Own core (null before the server placed it). */
  getHouse(): BuildingState | null;
  /** Within reach of the core (HOME_SLEEP_RANGE): storage and sleep allowed. */
  inReach(): boolean;
  openStorage(): void;
  /** Sleep at home (C2S sleep). */
  sleep?(): void;
  sleeping?(): boolean;
  /** Own buildings placed (SelfState.built). */
  built?(): number;
  /** Open the crafting panel on its "🏗 Xây dựng" tab. */
  openBuild?(): void;
  /** Obsolete since build mode (kept optional so older wiring still compiles; never called). */
  upgrade?(): void;
  reinforce?(): void;
  repair?(): void;
}

export function houseIcon(_level?: number): string {
  return '🏠';
}

function stat(label: string, value: string): HTMLElement {
  return el('div', { class: 'house-stat' }, [el('span', { class: 'muted', text: label }), el('b', { text: value })]);
}

export class HousePanel extends Panel {
  private readonly content = el('div', { class: 'house-content' });
  private sig = '';

  constructor(
    private readonly deps: HouseDeps,
    onClose: () => void,
  ) {
    super('🏠 Lõi nhà', 'panel-house', onClose);
    this.body.append(this.content);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const h = this.deps.getHouse();
    const reach = this.deps.inReach();
    const asleep = this.deps.sleeping?.() ?? false;
    const built = this.deps.built?.() ?? -1;
    const sig = `${h ? `${h.id}|${h.x}|${h.y}|${h.biome}` : '-'}|${reach}|${asleep}|${built}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (!h) {
      this.content.replaceChildren(el('div', { class: 'muted', text: 'Máy chủ đang đặt Lõi nhà cho bạn…' }));
      return;
    }
    this.content.replaceChildren(...this.render(h, reach, asleep, built));
  }

  private render(h: BuildingState, reach: boolean, asleep: boolean, built: number): Node[] {
    const out: (Node | null)[] = [];
    const sBtn = el('button', {
      class: 'btn btn-small',
      text: `📦 Kho (${HOME_STORAGE} ô)`,
      title: 'Cất đồ vào Lõi nhà; người cùng thị trấn cũng mở được',
      onclick: () => this.deps.openStorage(),
    });
    sBtn.disabled = !reach;
    out.push(
      el('div', { class: 'house-head' }, [
        el('div', { class: 'house-icon', text: '🏠' }),
        el('div', { class: 'house-title' }, [
          el('div', { class: 'house-name', text: 'Lõi nhà' }),
          el('div', { class: 'muted', text: `Tại (${h.x}, ${h.y}) · không bao giờ bị phá` }),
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
      el('div', { class: 'house-stats' }, [
        stat('🚩 Đất riêng', `bán kính ${HOME_CLAIM_RADIUS} ô`),
        stat('📦 Kho', `${HOME_STORAGE} ô`),
        stat('🧱 Công trình', built >= 0 ? `${built}/${BUILD_LIMIT}` : `tối đa ${BUILD_LIMIT}`),
        stat('🛏 Hồi sinh', 'giường gần nhất, không có thì ở đây'),
      ]),
    );
    if (this.deps.sleep) {
      out.push(
        el('div', { class: 'house-section house-sleep' }, [
          el('button', { class: 'btn btn-primary', text: asleep ? '💤 Đang ngủ' : '💤 Ngủ', disabled: !reach || asleep, onclick: () => this.deps.sleep?.() }),
          el('span', {
            class: 'hint',
            text: reach ? ' Ngủ hồi tỉnh táo và hồi máu nhanh. Mọi người cùng ngủ thì đêm trôi nhanh (trừ trăng máu).' : ` Lại gần Lõi nhà (${HOME_SLEEP_RANGE} ô) hoặc giường để ngủ.`,
          }),
        ]),
      );
    }
    const howto = el('div', { class: 'house-section core-howto' }, [
      el('div', { class: 'section-title', text: '🧱 Tự xây nhà' }),
      el('ul', { class: 'core-steps' }, [
        el('li', { text: 'Bảng Chế tạo (C) → thẻ 🏗 Xây dựng: tường, cửa, sàn, đuốc, bàn chế tạo, rương, giường, bẫy gai, tháp.' }),
        el('li', { text: 'Tường và cửa chặn quái. Ban đêm quái đến phá công trình: số con bằng số ngày.' }),
        el('li', { text: 'R: sửa công trình hư nặng nhất gần bạn (tốn một phần nguyên liệu).' }),
        el('li', { text: `Trong ${HOME_CLAIM_RADIUS} ô quanh Lõi nhà chỉ bạn và người cùng thị trấn được xây.` }),
        el('li', { text: 'Chế tạo cần đứng gần trạm thật: bàn chế tạo, lửa trại, trạm y tế.' }),
      ]),
      this.deps.openBuild ? el('div', { class: 'row' }, [el('button', { class: 'btn', text: '🏗 Mở thẻ Xây dựng', onclick: () => this.deps.openBuild?.() })]) : null,
    ]);
    out.push(howto);
    return out.filter((n): n is Node => n !== null);
  }
}

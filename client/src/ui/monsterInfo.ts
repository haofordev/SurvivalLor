/**
 * Monster info lines (rework phase 6, bestiary.ts): family, element of its hits, resist / weak chips and Vietnamese
 * behavior hints. Used by the target card (MonsterCard, appended under the HUD target bar) and the bestiary panel.
 * CSS: ui/bestiary.css.
 */
import { ELEMENT_INFO, ELEMENTS, FAMILY_NAME, MONSTERS, RESIST_SHOWN } from '../../../shared/index';
import type { Element, MonsterDef, MonsterKind } from '../../../shared/index';
import { el } from '../util/dom';
import './bestiary.css';

export interface ResistChip {
  e: Element;
  mult: number;
  /** 'weak' (takes more), 'resist' (less), 'immune' (0). */
  cls: 'weak' | 'resist' | 'immune';
  text: string;
}

const num = (n: number): string => (Math.round(n * 100) / 100).toString().replace('.', ',');

/** Resist entries that differ from 1 by at least RESIST_SHOWN, weak first. */
export function resistChips(d: MonsterDef | undefined): ResistChip[] {
  const out: ResistChip[] = [];
  for (const e of ELEMENTS) {
    const m = d?.resist?.[e];
    if (m === undefined || Math.abs(m - 1) < RESIST_SHOWN) continue;
    const i = ELEMENT_INFO[e];
    const cls = m <= 0 ? 'immune' : m > 1 ? 'weak' : 'resist';
    const text = cls === 'immune' ? `${i.icon} miễn` : `${i.icon} ${cls === 'weak' ? 'yếu' : 'kháng'} ×${num(m)}`;
    out.push({ e, mult: m, cls, text });
  }
  const rank = { weak: 0, resist: 1, immune: 2 } as const;
  return out.sort((a, b) => rank[a.cls] - rank[b.cls] || b.mult - a.mult);
}

/** Behavior hints in Vietnamese (one short phrase each). */
export function behaviorHints(d: MonsterDef | undefined): string[] {
  if (!d) return [];
  const h: string[] = [];
  switch (d.behavior) {
    case 'neutral': h.push('Trung lập: chỉ đánh khi bị chọc'); break;
    case 'passive': h.push('Không đánh, bỏ chạy'); break;
    case 'ranged': h.push('Bắn từ xa'); break;
    case 'caster': h.push('Dùng phép từ xa'); break;
    case 'ambush': h.push('Phục kích: ẩn rồi lao ra'); break;
    case 'brute': h.push('Đập đất có báo trước'); break;
    case 'flyer': h.push('Bay lượn né tránh'); break;
    default: break;
  }
  if (d.heal || d.behavior === 'healer') h.push('Chữa cho đồng loại');
  if (d.split || d.behavior === 'splitter') h.push('Tách đôi khi chết');
  if (d.burrow || d.behavior === 'burrower') h.push('Đào đất');
  if (d.charge || d.behavior === 'charger') h.push('Húc lao');
  if (d.pack) h.push('Đi theo bầy');
  if (d.regen) h.push('Tự hồi máu (lửa chặn)');
  if (d.shield) h.push('Khiên phía trước');
  if (d.thief) h.push('Ăn trộm xu');
  if (d.lifesteal) h.push('Hút máu');
  if (d.deathBurst) h.push('Nổ khi chết');
  if (d.nightBuff) h.push('Mạnh hơn ban đêm');
  if (d.despawnSec) h.push(`Biến mất sau ${d.despawnSec} giây`);
  if (d.evolution) h.push('Thử thách tiến hóa');
  return h;
}

/** "Thú · đòn 🔥 Lửa" */
export function familyLine(d: MonsterDef | undefined): string {
  if (!d) return '';
  const parts: string[] = [];
  if (d.family) parts.push(FAMILY_NAME[d.family]);
  const e = d.element ?? 'physical';
  if (d.damage > 0) parts.push(`đòn ${ELEMENT_INFO[e].icon} ${ELEMENT_INFO[e].name}`);
  return parts.join(' · ');
}

/** Rare / zone boss / world boss tags. */
export function rankTags(d: MonsterDef | undefined): string[] {
  if (!d) return [];
  const t: string[] = [];
  if (d.worldBoss) t.push('🌟 Boss thế giới');
  else if (d.zoneBoss) t.push('👑 Boss vùng');
  else if (d.boss || d.nestBoss || d.dungeonBoss) t.push('👑 Boss');
  if (d.rare) t.push('✨ Hiếm');
  return t;
}

export function chipRow(d: MonsterDef | undefined): HTMLElement[] {
  return resistChips(d).map((c) => {
    const e = el('span', { class: `mi-chip ${c.cls}`, text: c.text });
    e.style.setProperty('--el', ELEMENT_INFO[c.e].color);
    e.title = c.cls === 'immune' ? `Miễn nhiễm ${ELEMENT_INFO[c.e].name}` : `Nhận ×${num(c.mult)} sát thương ${ELEMENT_INFO[c.e].name}`;
    return e;
  });
}

/**
 * The extra lines of the target card: appended once under the HUD target bar (`.target-bar`, ui/hud.ts), updated
 * from Game each HUD tick with the targeted monster's kind (null hides it).
 */
export class MonsterCard {
  readonly root = el('div', { class: 'mi-card hidden' });
  private kind: MonsterKind | null | undefined;

  set(kind: MonsterKind | null): void {
    if (!this.root.isConnected) {
      const bar = document.querySelector('.target-bar');
      if (bar) bar.append(this.root);
    }
    if (kind === this.kind) return;
    this.kind = kind;
    const d = kind ? MONSTERS[kind] : undefined;
    const fam = familyLine(d);
    const chips = chipRow(d);
    const hints = behaviorHints(d);
    const tags = rankTags(d);
    const empty = !d || (!fam && !chips.length && !hints.length && !tags.length);
    this.root.classList.toggle('hidden', empty);
    if (empty) return this.root.replaceChildren();
    this.root.replaceChildren(
      fam || tags.length ? el('div', { class: 'mi-fam', text: [...tags, fam].filter(Boolean).join(' · ') }) : '',
      chips.length ? el('div', { class: 'mi-chips' }, chips) : '',
      hints.length ? el('div', { class: 'mi-hint', text: hints.join(' · ') }) : '',
    );
  }
}

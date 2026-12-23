/**
 * Lore notes (atlas 2026-12-18, shared/lore.ts): the paper-styled reader opened by S2C lore (E on a note), and the
 * texts the journal (N, "📜 Ghi chép") lists in LORE `order`. Texts come from LORE, or from the S2C lore message
 * when the note is not in this client's LORE table.
 */
import { LORE } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';

const received = new Map<string, { title: string; text: string }>();

export function rememberLore(id: string, title: string, text: string): void {
  received.set(id, { title, text });
}

/** Title and text of a read note (null if unknown). */
export function loreText(id: string): { title: string; text: string; order: number } | null {
  const d = LORE[id];
  if (d) return { title: d.title, text: d.text, order: d.order };
  const r = received.get(id);
  return r ? { ...r, order: 9999 } : null;
}

/** Read notes in journal order. */
export function loreEntries(ids: readonly string[]): { id: string; title: string; text: string }[] {
  const out: { id: string; title: string; text: string; order: number }[] = [];
  for (const id of ids) {
    const t = loreText(id);
    if (t) out.push({ id, ...t });
  }
  return out.sort((a, b) => a.order - b.order);
}

export class LorePanel extends Panel {
  private readonly paper = el('div', { class: 'lore-paper' });

  constructor(onClose: () => void) {
    super('📜 Ghi chép', 'panel-lore', onClose);
    this.body.append(this.paper, el('div', { class: 'hint lore-hint', text: 'Đã chép vào 📔 Nhật ký ([[journal]]), mục Ghi chép.' }));
  }

  openNote(title: string, text: string): void {
    this.paper.replaceChildren(
      el('div', { class: 'lore-title', text: title }),
      ...text.split(/\n+/).map((p) => el('p', { class: 'lore-text', text: p })),
    );
    this.show();
  }
}

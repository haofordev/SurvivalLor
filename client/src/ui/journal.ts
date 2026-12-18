/**
 * Journal panel (📔 Nhật ký, key N; survival 2026-12-18): JOURNAL_INTRO and the journal pages of the STORY goals the
 * player reached (SelfState.journal), grouped by chapter (CHAPTERS), newest first, with the current goal on top.
 * Atlas 2026-12-18: a "📜 Ghi chép" section with the lore notes read (SelfState.lore), in LORE order.
 */
import { CHAPTERS, JOURNAL_INTRO, STORY } from '../../../shared/index';
import type { SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { loreEntries } from './lore';
import { Panel } from './panel';
import './survival.css';

export function chapterName(n: number): string {
  const c = CHAPTERS.find((x) => x.n === n);
  return c ? `Chương ${c.n}: ${c.name}` : `Chương ${n}`;
}

export class JournalPanel extends Panel {
  private sig = '';
  private readonly content = el('div', { class: 'journal' });

  constructor(
    private readonly getMe: () => SelfState,
    onClose: () => void,
  ) {
    super('📔 Nhật ký', 'panel-journal', onClose);
    this.body.append(this.content);
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.getMe();
    const pages = me.journal ?? [];
    const goal = typeof me.goal === 'number' ? me.goal : -1;
    const lore = me.lore ?? [];
    const sig = `${pages.join(',')}|${goal}|${lore.join(',')}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const out: HTMLElement[] = [];
    const cur = goal >= 0 && goal < STORY.length ? STORY[goal] : null;
    if (cur) {
      out.push(
        el('div', { class: 'journal-current' }, [
          el('div', { class: 'journal-chapter', text: chapterName(cur.chapter ?? 1) }),
          el('div', { class: 'journal-goal', text: `🎯 Đang làm: ${cur.title}` }),
          el('div', { class: 'muted', text: cur.hint }),
        ]),
      );
    } else if (goal >= STORY.length) out.push(el('div', { class: 'journal-current', text: '🏆 Bạn đã đi hết những trang nhật ký hiện có.' }));

    // Pages by chapter, newest chapter and newest page first.
    const byChapter = new Map<number, { title: string; text: string }[]>();
    for (let i = STORY.length - 1; i >= 0; i--) {
      const g = STORY[i];
      if (!g.journal || !pages.includes(g.id)) continue;
      const ch = g.chapter ?? 1;
      if (!byChapter.has(ch)) byChapter.set(ch, []);
      byChapter.get(ch)!.push({ title: g.title, text: g.journal });
    }
    // Lore notes found in the world.
    const notes = loreEntries(lore);
    out.push(el('div', { class: 'journal-chapter-head', text: `📜 Ghi chép (${notes.length})` }));
    if (!notes.length) out.push(el('div', { class: 'muted journal-empty', text: 'Chưa đọc tờ giấy nào. Tìm trong nhà bỏ hoang, trại, bệnh viện… (E để đọc).' }));
    for (const n of notes) {
      out.push(el('details', { class: 'journal-note' }, [el('summary', { class: 'journal-page-title', text: n.title }), el('div', { class: 'journal-text lore-text', text: n.text })]));
    }
    const intro = { title: 'Trang đầu', text: JOURNAL_INTRO };
    if (!byChapter.has(1)) byChapter.set(1, []);
    byChapter.get(1)!.push(intro);
    for (const ch of [...byChapter.keys()].sort((a, b) => b - a)) {
      out.push(el('div', { class: 'journal-chapter-head', text: chapterName(ch) }));
      for (const p of byChapter.get(ch)!) {
        out.push(el('div', { class: 'journal-page' }, [el('div', { class: 'journal-page-title', text: p.title }), el('div', { class: 'journal-text', text: p.text })]));
      }
    }
    this.content.replaceChildren(...out);
  }
}

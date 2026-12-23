/**
 * QuestTracker (left-middle, HUD redesign 2026-12-22). Folded: "🎯 3/32 · Bàn chế tạo  0/1" and a thin progress line;
 * open: chapter, what to do and the reward. At most three objectives: the story goal, the class trial of the next
 * evolution and the running party quest. A new goal flashes, posts a "quest" notification and folds the card again; ✕ untracks (HUD settings or
 * the quest menu bring it back).
 */
import type { NeedLine, PartyQuestView } from '../../../../shared/index';
import { el } from '../../util/dom';
import { notifier } from './notify';
import { hudPrefs, setHudPref } from './prefs';

export interface StoryGoal {
  index: number;
  total: number;
  title: string;
  hint: string;
  progress: { have: number; need: number } | null;
  reward: string;
  chapter?: string;
}

export class QuestTracker {
  readonly root: HTMLElement;
  private readonly story = el('div', { class: 'qt-goal qt-story hidden' });
  private readonly sTitle = el('span', { class: 'qt-title' });
  private readonly sCount = el('b', { class: 'qt-count' });
  private readonly sFill = el('i');
  private readonly sMore = el('div', { class: 'qt-more' });
  private readonly trial = el('div', { class: 'qt-goal qt-trial hidden' });
  private readonly fold = el('button', { class: 'qt-btn', type: 'button' });
  private readonly close = el('button', { class: 'qt-btn', type: 'button', text: '✕', title: 'Ẩn theo dõi nhiệm vụ (bật lại ở ☰ → Giao diện HUD)' });
  private storySig = '';
  private trialSig = '';
  private readonly party = el('div', { class: 'qt-goal qt-party hidden' });
  private partySig = '';
  private lastIndex = -1;

  constructor(onOpenLog: () => void, onOpenParty: () => void) {
    this.party.addEventListener('click', onOpenParty);
    this.fold.addEventListener('click', (e) => {
      e.stopPropagation();
      setHudPref('questExpanded', !hudPrefs.questExpanded);
    });
    this.close.addEventListener('click', (e) => {
      e.stopPropagation();
      setHudPref('questTracker', false);
    });
    const head = el('div', { class: 'qt-head' }, [el('span', { class: 'qt-ico', text: '🎯' }), this.sTitle, this.sCount]);
    head.addEventListener('click', () => setHudPref('questExpanded', !hudPrefs.questExpanded));
    head.addEventListener('dblclick', () => onOpenLog());
    this.story.append(head, el('div', { class: 'qt-track' }, [this.sFill]), this.sMore);
    this.root = el('div', { class: 'hud-card qt' }, [el('div', { class: 'qt-tools' }, [this.fold, this.close]), this.story, this.trial, this.party]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  setStory(v: StoryGoal | null): void {
    const sig = v ? JSON.stringify(v) : '';
    if (sig === this.storySig) return;
    this.storySig = sig;
    const show = !!v && v.index !== 0;
    this.story.classList.toggle('hidden', !show);
    if (v && v.index !== 0) {
      this.sTitle.textContent = `${v.index}/${v.total} · ${v.title}`;
      this.sCount.textContent = v.progress ? `${Math.min(v.progress.have, v.progress.need)}/${v.progress.need}` : '';
      this.sFill.parentElement!.classList.toggle('hidden', !v.progress);
      if (v.progress) this.sFill.style.width = `${Math.min(100, (v.progress.have / Math.max(1, v.progress.need)) * 100)}%`;
      this.sMore.replaceChildren(
        ...(v.chapter ? [el('div', { class: 'qt-chapter', text: v.chapter })] : []),
        el('div', { class: 'qt-hint', text: v.hint }),
        el('div', { class: 'qt-reward', text: `Thưởng: ${v.reward}` }),
      );
    }
    if (v && this.lastIndex !== -1 && v.index !== this.lastIndex) {
      // New goal: flash, fold back, tell once.
      this.story.classList.remove('flash');
      void this.story.offsetWidth;
      this.story.classList.add('flash');
      if (hudPrefs.questExpanded) setHudPref('questExpanded', false);
      notifier()?.note(v.index === 0 ? '🏆 Đã hoàn thành mọi nhiệm vụ cốt truyện' : `🎯 Nhiệm vụ mới: ${v.title}`, 'quest', 3600);
    }
    if (v) this.lastIndex = v.index;
    this.sync();
  }

  setTrial(n: NeedLine | null): void {
    const sig = n ? `${n.text}|${n.have}` : '';
    if (sig === this.trialSig) return;
    this.trialSig = sig;
    this.trial.classList.toggle('hidden', !n);
    if (n) {
      const fill = el('i');
      fill.style.width = `${Math.min(100, (n.have / Math.max(1, n.want)) * 100)}%`;
      this.trial.replaceChildren(
        el('div', { class: 'qt-head' }, [el('span', { class: 'qt-ico', text: n.icon }), el('span', { class: 'qt-title', text: n.text }), el('b', { class: 'qt-count', text: `${Math.min(n.have, n.want).toLocaleString('vi-VN')}/${n.want.toLocaleString('vi-VN')}` })]),
        el('div', { class: 'qt-track' }, [fill]),
      );
    }
    this.sync();
  }

  /** The running party quest (null hides it). */
  setParty(q: PartyQuestView | null): void {
    const sig = q ? `${q.def.id}|${q.def.title}|${q.progress}|${q.def.count}` : '';
    if (sig === this.partySig) return;
    this.partySig = sig;
    this.party.classList.toggle('hidden', !q);
    if (q) {
      const fill = el('i');
      fill.style.width = `${Math.min(100, (q.progress / Math.max(1, q.def.count)) * 100)}%`;
      this.party.title = 'Nhiệm vụ nhóm: bấm để xem ai đã góp gì';
      this.party.replaceChildren(
        el('div', { class: 'qt-head' }, [el('span', { class: 'qt-ico', text: '🚩' }), el('span', { class: 'qt-title', text: q.def.title }), el('b', { class: 'qt-count', text: `${q.progress}/${q.def.count}` })]),
        el('div', { class: 'qt-track' }, [fill]),
      );
    }
    this.sync();
  }

  applyPrefs(): void {
    this.root.classList.toggle('open', hudPrefs.questExpanded);
    this.fold.textContent = hudPrefs.questExpanded ? '▴' : '▾';
    this.fold.title = hudPrefs.questExpanded ? 'Thu gọn' : 'Xem chi tiết';
    this.sync();
  }

  private sync(): void {
    const any = !this.story.classList.contains('hidden') || !this.trial.classList.contains('hidden') || !this.party.classList.contains('hidden');
    this.root.classList.toggle('hidden', !any || !hudPrefs.questTracker);
  }
}

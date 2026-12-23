/**
 * InteractionPrompt (HUD redesign 2026-12-22): one small line above the action bar, only while something is in reach:
 * "[E] Nói chuyện — Thợ rèn Lâm", "[E] Mở — Rương", "[F] Uống nước hồ". Game.promptView picks the single most relevant
 * thing (the same order E uses). `ok: false` shows it greyed with the reason.
 */
import { el } from '../../util/dom';
import { keyOf, type Action } from '../../game/bindings';

export interface PromptLine {
  /** The action whose key is shown; 'hold' = the interact key, held. */
  key: Action | 'hold' | '';
  verb: string;
  name?: string;
  /** Small note after the name (cost, warning). */
  note?: string;
  ok?: boolean;
}

export class InteractionPrompt {
  readonly root = el('div', { class: 'ip hidden' });
  private sig = '';

  set(lines: PromptLine[]): void {
    const sig = keyOf('interact') + lines.map((l) => `${l.key}|${l.verb}|${l.name}|${l.note}|${l.ok}`).join('#');
    if (sig === this.sig) return;
    this.sig = sig;
    this.root.classList.toggle('hidden', !lines.length);
    this.root.replaceChildren(
      ...lines.map((l) =>
        el('div', { class: `ip-line${l.ok === false ? ' no' : ''}` }, [
          l.key ? el('kbd', { text: l.key === 'hold' ? `Giữ ${keyOf('interact')}` : keyOf(l.key) }) : '',
          el('span', { class: 'ip-verb', text: l.verb }),
          l.name ? el('span', { class: 'ip-name', text: `— ${l.name}` }) : '',
          l.note ? el('span', { class: 'ip-note', text: l.note }) : '',
        ]),
      ),
    );
  }
}

/**
 * Party frames (rework phase 8, shared/party.ts): the up to four other members under the quest tracker, one small row each:
 * class, name, level and health; dead, offline or elsewhere ("Hầm ngục tầng 3") instead of the level. A click opens the
 * party tab of the player list. Hidden without a party, or with "Khung tổ đội" off in the HUD settings.
 */
import { CLASSES } from '../../../../shared/index';
import type { ClassId, PartyMemberView, PartyView } from '../../../../shared/index';
import { classIcon } from '../../game/party';
import { el } from '../../util/dom';
import { bindTip } from '../tooltip';
import { hudPrefs } from './prefs';

interface Row {
  root: HTMLElement;
  ico: HTMLElement;
  name: HTMLElement;
  info: HTMLElement;
  fill: HTMLElement;
  m: PartyMemberView;
  lead: boolean;
}

/** "Hầm ngục hang đá, tầng 3/10" → "Hầm tầng 3": the row is narrow, the tooltip has it all. */
const short = (place: string): string => place.replace(/^.*, tầng (\d+).*$/, 'Hầm tầng $1');

export class PartyFrames {
  readonly root = el('div', { class: 'hud-card pf hidden' });
  private readonly rows = new Map<string, Row>();
  private any = false;

  constructor(onOpen: () => void) {
    this.root.addEventListener('click', onOpen);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  set(party: PartyView | null, me: string): void {
    const others = party ? party.members.filter((m) => m.key !== me) : [];
    this.any = others.length > 0;
    const keep = new Set(others.map((m) => m.key));
    for (const [k, r] of this.rows) {
      if (keep.has(k)) continue;
      r.root.remove();
      this.rows.delete(k);
    }
    others.forEach((m, i) => {
      let r = this.rows.get(m.key);
      if (!r) this.rows.set(m.key, (r = this.make(m)));
      if (this.root.children[i] !== r.root) this.root.insertBefore(r.root, this.root.children[i] ?? null);
      r.m = m;
      r.lead = party!.leader === m.key;
      this.fill(r);
    });
    this.applyPrefs();
  }

  applyPrefs(): void {
    this.root.classList.toggle('hidden', !this.any || !hudPrefs.party);
  }

  private make(m: PartyMemberView): Row {
    const ico = el('span', { class: 'pf-ico' });
    const name = el('b', { class: 'pf-name' });
    const info = el('small', { class: 'pf-info' });
    const fill = el('i');
    const root = el('div', { class: 'pf-row' }, [ico, el('div', { class: 'pf-main' }, [el('div', { class: 'pf-line' }, [name, info]), el('div', { class: 'pf-track' }, [fill])])]);
    const r: Row = { root, ico, name, info, fill, m, lead: false };
    bindTip(root, () => {
      const v = r.m;
      const cls = v.cls ? CLASSES[v.cls as ClassId]?.name : null;
      return {
        title: `${r.lead ? '👑 ' : ''}${v.name}`,
        lines: [
          `Cấp ${v.level} · ${cls ?? 'chưa có lớp'}`,
          !v.online ? 'Mất kết nối, còn giữ chỗ một lúc' : v.dead ? '💀 Đã gục ngã' : `❤ ${Math.ceil(v.hp)}/${v.maxHp}`,
          ...(v.online && v.place ? [`Đang ở ${v.place}`] : []),
          ...(v.online && !v.dead ? [v.together ? 'Ở gần bạn: chia XP và tính chung công' : 'Ở xa bạn: không chia XP'] : []),
        ],
      };
    });
    return r;
  }

  private fill(r: Row): void {
    const m = r.m;
    const text = (n: HTMLElement, t: string) => {
      if (n.textContent !== t) n.textContent = t;
    };
    text(r.ico, classIcon(m.cls));
    text(r.name, `${r.lead ? '👑 ' : ''}${m.name}`);
    text(r.info, !m.online ? 'mất kết nối' : m.dead ? '💀 gục ngã' : m.place ? short(m.place) : `Lv ${m.level}`);
    const pct = !m.online || m.dead ? 0 : Math.max(0, Math.min(100, (100 * m.hp) / Math.max(1, m.maxHp)));
    r.fill.style.width = `${pct}%`;
    const cls = `pf-row${!m.online ? ' off' : m.dead ? ' dead' : pct < 30 ? ' low' : ''}${m.together ? '' : ' far'}${m.place ? ' away' : ''}`;
    if (r.root.className !== cls) r.root.className = cls;
  }
}

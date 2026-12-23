/**
 * Player list (key P): every character of the world, online ones first (S2C `players`), re-requested every
 * PLAYER_LIST_REFRESH_SEC while open. Online players other than yourself can be invited to trade and to the own party; the
 * second tab is the party (party.ts).
 */
import { BIOMES, CLASSES, PARTY_MAX, PLAYER_LIST_REFRESH_SEC, TRADE_INVITE_COOLDOWN_SEC } from '../../../shared/index';
import type { C2S, PlayerListEntry } from '../../../shared/index';
import { nameColor } from '../util/color';
import { el } from '../util/dom';
import { Panel } from './panel';
import { PartyTab, type PartyDeps } from './party';
import './trade.css';

export interface PlayersDeps {
  username: string;
  send(msg: C2S): void;
  party: Omit<PartyDeps, 'me' | 'send' | 'showPlayers'>;
}

/** The invite button stays disabled this long after a click (the server refuses faster repeats anyway). */
const INVITE_LOCK_MS = Math.max(2, TRADE_INVITE_COOLDOWN_SEC) * 1000;

interface Row {
  root: HTMLElement;
  main: HTMLElement;
  dist: HTMLElement;
  btn: HTMLButtonElement;
  pbtn: HTMLButtonElement;
  sig: string;
}

export class PlayersPanel extends Panel {
  private list: PlayerListEntry[] | null = null;
  private readonly head = el('div', { class: 'pl-head' });
  private readonly rowsEl = el('div', { class: 'pl-list' });
  /** Rows by username: kept across refreshes so a button under the cursor is never replaced mid-click. */
  private readonly rows = new Map<string, Row>();
  /** username → performance.now() of the last invite sent from this panel. */
  private readonly invitedAt = new Map<string, number>();
  private readonly partyAt = new Map<string, number>();
  private readonly partyTab: PartyTab;
  private readonly tabs = new Map<'players' | 'party', HTMLButtonElement>();
  private readonly pages: Record<'players' | 'party', HTMLElement>;
  private tab: 'players' | 'party' = 'players';
  private timer = 0;
  private sig = '';

  constructor(
    private readonly deps: PlayersDeps,
    onClose: () => void,
  ) {
    super('👥 Người chơi', 'panel-players', onClose);
    this.partyTab = new PartyTab({ ...deps.party, me: deps.username.toLowerCase(), send: deps.send, showPlayers: () => this.setTab('players') });
    const bar = el('div', { class: 'pl-tabs' });
    for (const id of ['players', 'party'] as const) {
      const b = el('button', { class: 'pl-tab', type: 'button', onclick: () => this.setTab(id) });
      this.tabs.set(id, b);
      bar.append(b);
    }
    const list = el('div', { class: 'pl-page' });
    this.pages = { players: list, party: this.partyTab.root };
    this.body.append(bar, list, this.partyTab.root);
    list.append(
      this.head,
      this.rowsEl,
      el('div', {
        class: 'hint',
        text: '🤝 Mời người đang online giao dịch, ở đâu trên bản đồ cũng được: mỗi bên chọn đồ đưa ra, cả hai bấm Sẵn sàng là xong. Đồ đã nâng cấp giữ nguyên cấp.',
      }),
    );
  }

  show(): void {
    super.show();
    this.request();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.request(), PLAYER_LIST_REFRESH_SEC * 1000);
  }

  setTab(id: 'players' | 'party'): void {
    this.tab = id;
    this.refresh(true);
  }

  hide(): void {
    super.hide();
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  setList(list: PlayerListEntry[]): void {
    this.list = list;
    this.refresh(true);
  }

  /** The last list the server sent (guest picker of the house panel). */
  known(): readonly PlayerListEntry[] {
    return this.list ?? [];
  }

  private request(): void {
    this.deps.send({ t: 'players' });
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const party = this.deps.party.getParty();
    const invites = party ? 0 : this.deps.party.getInvites().length;
    for (const [id, b] of this.tabs) {
      const text = id === 'players' ? '👥 Mọi người' : `🚩 Tổ đội${party ? ` (${party.members.length}/${PARTY_MAX})` : invites ? ' ❗' : ''}`;
      if (b.textContent !== text) b.textContent = text;
      b.classList.toggle('on', id === this.tab);
      this.pages[id].classList.toggle('hidden', id !== this.tab);
    }
    if (this.tab === 'party') return this.partyTab.refresh();
    const now = performance.now();
    for (const [name, at] of this.partyAt) if (now - at >= INVITE_LOCK_MS) this.partyAt.delete(name);
    let locks = '';
    for (const [name, at] of this.invitedAt) {
      if (now - at < INVITE_LOCK_MS) locks += `${name},`;
      else this.invitedAt.delete(name);
    }
    const sig = `${this.list ? JSON.stringify(this.list) : '-'}|${locks}|${[...this.partyAt.keys()]}|${party ? `${party.leader}${party.members.map((m) => m.key)}` : ''}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    if (!this.list) {
      this.head.textContent = 'Đang tải…';
      this.rowsEl.replaceChildren();
      return;
    }
    const online = this.list.filter((p) => p.online).length;
    this.head.replaceChildren(`${online} đang online`, el('span', { class: 'muted', text: ` · ${this.list.length} người chơi` }));
    if (!this.list.length) {
      this.rows.clear();
      this.rowsEl.replaceChildren(el('div', { class: 'pl-empty muted', text: 'Chưa có ai trong thế giới.' }));
      return;
    }

    const seen = new Set<string>();
    const order: HTMLElement[] = [];
    for (const p of this.list) {
      seen.add(p.name);
      let r = this.rows.get(p.name);
      if (!r) {
        r = this.makeRow(p.name);
        this.rows.set(p.name, r);
      }
      this.fillRow(r, p, now);
      order.push(r.root);
    }
    for (const [name, r] of this.rows) {
      if (seen.has(name)) continue;
      r.root.remove();
      this.rows.delete(name);
    }
    // Re-append only when the order changed (keeps rows, and the button under the cursor, in place).
    const cur = Array.from(this.rowsEl.children);
    if (cur.length !== order.length || cur.some((c, i) => c !== order[i])) this.rowsEl.replaceChildren(...order);
  }

  private makeRow(name: string): Row {
    const main = el('div', { class: 'pl-main' });
    const dist = el('span', { class: 'pl-dist' });
    const btn = el('button', { class: 'btn btn-primary btn-small', text: '🤝 Giao dịch', onclick: () => this.invite(name) });
    const pbtn = el('button', { class: 'btn btn-small pl-party', text: '🚩 Mời nhóm', onclick: () => this.inviteParty(name) });
    const root = el('div', { class: 'pl-row' }, [el('span', { class: 'online-dot' }), main, dist, el('div', { class: 'pl-action' }, [pbtn, btn])]);
    return { root, main, dist, btn, pbtn, sig: '' };
  }

  private fillRow(r: Row, p: PlayerListEntry, now: number): void {
    const self = p.name === this.deps.username;
    const locked = now - (this.invitedAt.get(p.name) ?? -1e9) < INVITE_LOCK_MS;
    const party = this.deps.party.getParty();
    const inParty = !!party?.members.some((m) => m.key === p.name.toLowerCase());
    // Only the leader invites; alone, the first accepted invitation makes the party.
    const mayParty = p.online && !self && !inParty && (!party || (party.leader === this.deps.username.toLowerCase() && party.members.length < PARTY_MAX));
    const asked = this.partyAt.has(p.name);
    const sig = `${JSON.stringify(p)}|${locked ? 1 : 0}|${mayParty}|${asked}|${inParty}`;
    if (sig === r.sig) return;
    r.sig = sig;

    r.root.classList.toggle('offline', !p.online);
    r.root.classList.toggle('self', self);
    r.root.querySelector('.online-dot')?.classList.toggle('on', p.online);

    const nick = el('span', { class: 'pl-nick', text: p.nick || p.name });
    nick.style.color = nameColor(p.name);
    const cls = p.cls ? CLASSES[p.cls] : null;
    const clsIcon = cls ? el('span', { class: 'pl-cls', text: cls.icon, title: `${cls.name} · ${cls.role}` }) : el('span', { class: 'pl-cls none', text: '❔', title: 'Người sống sót (chưa có lớp)' });
    if (cls) clsIcon.style.setProperty('--cls', cls.color);
    const biome = p.biome ? BIOMES[p.biome] : null;
    const meta = el('div', { class: 'pl-meta' }, [
      el('span', { text: `Lv ${p.level}${cls ? ` · ${cls.name}` : ''}` }),
      p.home ? el('span', { text: '🏠', title: 'Đã có nhà' }) : null,
      biome ? el('span', { text: `${biome.icon} ${biome.name}`, title: biome.desc }) : null,
      p.town ? el('span', { text: `🏘️ ${p.town}`, title: 'Thành' }) : null,
    ]);
    r.main.replaceChildren(
      el('div', { class: 'pl-name' }, [
        clsIcon,
        nick,
        p.nick ? el('span', { class: 'pl-user', text: p.name }) : null,
        self ? el('span', { class: 'muted', text: '(bạn)' }) : null,
        p.admin ? el('span', { class: 'pl-badge admin', text: 'Admin' }) : null,
        inParty && !self ? el('span', { class: 'pl-badge party', text: '🚩 cùng tổ đội' }) : null,
        p.trading ? el('span', { class: 'pl-badge trading', text: '🤝 đang giao dịch' }) : null,
      ]),
      meta,
    );

    r.dist.classList.toggle('off', !p.online);
    r.dist.classList.toggle('dungeon', p.online && !!p.dungeon);
    if (!p.online) {
      r.dist.textContent = 'Offline';
      r.dist.title = '';
    } else if (p.dungeon) {
      r.dist.textContent = `${p.dead ? '💀 ' : ''}⛓ Hầm ngục tầng ${p.dungeon}`;
      r.dist.title = self ? 'Bạn đang ở trong hầm ngục' : 'Đang ở trong hầm ngục (vẫn giao dịch được)';
    } else if (p.dead) {
      r.dist.textContent = '💀';
      r.dist.title = 'Đã gục ngã';
    } else if (self) {
      r.dist.textContent = '';
      r.dist.title = '';
    } else {
      r.dist.textContent = `${Math.round(p.dist ?? 0)} m`;
      r.dist.title = 'Khoảng cách tới bạn';
    }

    const canInvite = p.online && !self && !p.trading;
    r.btn.classList.toggle('hidden', !canInvite);
    r.btn.disabled = locked;
    r.btn.textContent = locked ? '✔ Đã mời' : '🤝 Giao dịch';
    r.btn.title = locked ? 'Đã gửi lời mời, chờ trả lời' : `Mời ${p.nick || p.name} giao dịch`;
    r.pbtn.classList.toggle('hidden', !mayParty);
    r.pbtn.disabled = asked;
    r.pbtn.textContent = asked ? '✔ Đã mời' : '🚩 Mời nhóm';
    r.pbtn.title = asked ? 'Đã gửi lời mời, chờ trả lời' : `Mời ${p.nick || p.name} vào tổ đội`;
  }

  private inviteParty(name: string): void {
    if (this.partyAt.has(name)) return;
    this.deps.send({ t: 'partyInvite', name });
    this.partyAt.set(name, performance.now());
    this.refresh(true);
  }

  private invite(name: string): void {
    const at = this.invitedAt.get(name);
    if (at !== undefined && performance.now() - at < INVITE_LOCK_MS) return;
    this.deps.send({ t: 'tradeInvite', name });
    this.invitedAt.set(name, performance.now());
    this.refresh(true);
  }
}

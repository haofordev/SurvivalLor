/**
 * 📖 Sổ quái (bestiary, rework phase 6; panel id 'bestiary', key Y). Monsters by zone: the zone's fauna (ZONE_FAUNA,
 * START_FAUNA plus the old kinds for the start zone), its boss (ZONE_BOSS_KIND), then lairs / dungeons and the
 * "anywhere" kinds (treasure goblin, trial wraith, world bosses). A kind seen in a snapshot (noteSeen, from Game) is
 * remembered in localStorage per username and shows its art, family, level band, behavior, element, resists and
 * drops; unseen kinds show "???".
 */
import { ITEMS, MONSTERS, START_FAUNA, WORLD_BOSS_KINDS, ZONE_BOSS_KIND, ZONE_FAUNA, ZONES, ZONE_ORDER, TRIAL_KIND } from '../../../shared/index';
import type { MonsterKind, ZoneId } from '../../../shared/index';
import { beastArt, buildBeast } from '../game/art/beasts';
import { buildMonsterFigure, monsterFigure } from '../game/art/monsterFigure';
import { buildMonster, hasLegacyArt } from '../game/art/monsters';
import { el } from '../util/dom';
import { behaviorHints, chipRow, familyLine, rankTags } from './monsterInfo';
import { Panel } from './panel';

interface Section {
  id: string;
  icon: string;
  name: string;
  band: string;
  kinds: MonsterKind[];
}

const START_OLD: MonsterKind[] = ['zombie', 'wolf', 'brute', 'corrupted_wolf', 'shadow_stalker', 'poison_crawler', 'necromancer', 'rock_golem', 'deer', 'guardian'];
const LAIR_KINDS: MonsterKind[] = ['skeleton', 'bat', 'nest_lord', 'dungeon_lord'];

const uniq = (a: MonsterKind[]): MonsterKind[] => [...new Set(a)].filter((k) => !!MONSTERS[k]);

function sections(): Section[] {
  const out: Section[] = [];
  for (const z of ZONE_ORDER as ZoneId[]) {
    const def = ZONES[z];
    const fauna = z === 'start' ? [...START_FAUNA.map((f) => f.kind), ...START_OLD] : [...ZONE_FAUNA[z].map((f) => f.kind), ZONE_BOSS_KIND[z]];
    out.push({ id: z, icon: def.icon, name: def.name, band: `cấp ${def.min}–${def.max}`, kinds: uniq(fauna.filter((k) => k !== 'treasure_goblin')) });
  }
  out.push({ id: 'lairs', icon: '🕳️', name: 'Ổ quái & hầm ngục', band: 'theo nguy hiểm', kinds: uniq(LAIR_KINDS) });
  out.push({ id: 'any', icon: '🌍', name: 'Khắp nơi', band: 'mọi cấp', kinds: uniq(['treasure_goblin', TRIAL_KIND, ...WORLD_BOSS_KINDS]) });
  return out;
}

// ---------------------------------------------------------------- seen kinds (localStorage per username)

const SEEN_KEY = 'wso_bestiary_';
let seenUser = '';
let seen = new Set<MonsterKind>();
let saveTimer = 0;

function loadSeen(user: string): void {
  if (user === seenUser) return;
  seenUser = user;
  try {
    const raw = localStorage.getItem(SEEN_KEY + user);
    seen = new Set(raw ? (JSON.parse(raw) as MonsterKind[]) : []);
  } catch {
    seen = new Set();
  }
}

/** Called by Game for each monster kind in a snapshot (cheap: a Set lookup). */
export function noteSeen(user: string, kind: MonsterKind): boolean {
  loadSeen(user);
  if (seen.has(kind) || !MONSTERS[kind] || MONSTERS[kind].behavior === 'static') return false;
  seen.add(kind);
  if (!saveTimer) {
    saveTimer = window.setTimeout(() => {
      saveTimer = 0;
      try {
        localStorage.setItem(SEEN_KEY + seenUser, JSON.stringify([...seen]));
      } catch {
        /* storage full / disabled: keep in memory */
      }
    }, 1000);
  }
  return true;
}

export function hasSeen(user: string, kind: MonsterKind): boolean {
  loadSeen(user);
  return seen.has(kind);
}

// ---------------------------------------------------------------- preview

const previews = new Map<string, HTMLCanvasElement>();
const PREVIEW = 76;

function preview(kind: MonsterKind): HTMLCanvasElement {
  const key = kind + (monsterFigure(kind) ? '3' : '');
  const hit = previews.get(key);
  if (hit) return hit;
  const c = el('canvas', { class: 'bst-art', width: PREVIEW, height: PREVIEW });
  try {
    const figure = monsterFigure(kind);
    const sp = figure ? buildMonsterFigure(kind, 1, 'idle', 0, '') : !hasLegacyArt(kind) && beastArt(kind) ? buildBeast(kind, 1, 'idle', 0, 1, 0) : buildMonster(kind, 1, 'idle', 0, 1, 0);
    const g = c.getContext('2d')!;
    const k = Math.min((PREVIEW - 4) / sp.w, (PREVIEW - 4) / sp.h, 2);
    const w = sp.w * k;
    const h = sp.h * k;
    g.imageSmoothingEnabled = figure;
    g.imageSmoothingQuality = 'high';
    g.drawImage(sp.c, (PREVIEW - w) / 2, PREVIEW - 2 - h, w, h);
  } catch {
    /* no art: empty canvas */
  }
  previews.set(key, c);
  return c;
}

function copyCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = el('canvas', { class: 'bst-art', width: src.width, height: src.height });
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

// ---------------------------------------------------------------- panel

export class BestiaryPanel extends Panel {
  private readonly tabs = el('div', { class: 'bst-tabs' });
  private readonly list = el('div', { class: 'bst-list' });
  private readonly head = el('div', { class: 'bst-head' });
  private readonly all = sections();
  private cur = 'start';
  private sig = '';

  constructor(
    private readonly username: string,
    private readonly currentZone: () => ZoneId | null,
    onClose: () => void,
  ) {
    super('📖 Sổ quái', 'panel-bestiary', onClose);
    this.body.append(this.tabs, this.head, this.list);
  }

  override show(): void {
    const z = this.currentZone();
    if (z && this.all.some((s) => s.id === z)) this.cur = z;
    super.show();
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    loadSeen(this.username);
    const sig = `${this.cur}|${seen.size}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.tabs.replaceChildren(
      ...this.all.map((s) => {
        const n = s.kinds.filter((k) => seen.has(k)).length;
        return el('button', {
          class: `bst-tab${s.id === this.cur ? ' on' : ''}`,
          text: `${s.icon} ${n}/${s.kinds.length}`,
          title: s.name,
          onclick: () => {
            this.cur = s.id;
            this.refresh(true);
          },
        });
      }),
    );
    const s = this.all.find((x) => x.id === this.cur) ?? this.all[0];
    const got = new Set(this.all.flatMap((x) => x.kinds.filter((k) => seen.has(k)))).size;
    this.head.replaceChildren(
      el('b', { text: `${s.icon} ${s.name}` }),
      el('span', { class: 'bst-band', text: ` · ${s.band}` }),
      el('span', { class: 'bst-count', text: `Đã gặp ${got} loại` }),
    );
    this.list.replaceChildren(...s.kinds.map((k) => this.card(k, s)));
  }

  private card(kind: MonsterKind, s: Section): HTMLElement {
    const d = MONSTERS[kind];
    const tags = rankTags(d);
    const cls = `bst-card${tags.length ? ' marked' : ''}${d.rare ? ' rare' : ''}${tags.some((t) => t.includes('Boss')) ? ' boss' : ''}`;
    if (!seen.has(kind)) {
      return el('div', { class: `${cls} unseen` }, [
        el('div', { class: 'bst-art unknown', text: '❔' }),
        el('div', { class: 'bst-info' }, [
          el('div', { class: 'bst-name', text: '???' }),
          tags.length ? el('div', { class: 'bst-tags', text: tags.join(' · ') }) : '',
          el('div', { class: 'bst-hint', text: 'Chưa gặp. Tìm nó ở vùng này.' }),
        ]),
      ]);
    }
    const drops = (d.drops ?? []).filter((x) => ITEMS[x.item]);
    const hints = behaviorHints(d);
    const chips = chipRow(d);
    return el('div', { class: cls }, [
      copyCanvas(preview(kind)),
      el('div', { class: 'bst-info' }, [
        el('div', { class: 'bst-name', text: d.name }),
        tags.length ? el('div', { class: 'bst-tags', text: tags.join(' · ') }) : '',
        el('div', { class: 'bst-line', text: [familyLine(d), s.band, `${d.maxHp} máu gốc`].filter(Boolean).join(' · ') }),
        hints.length ? el('div', { class: 'bst-hint', text: hints.join(' · ') }) : '',
        chips.length ? el('div', { class: 'mi-chips' }, chips) : '',
        drops.length
          ? el('div', { class: 'bst-drops' }, [
              'Rơi: ',
              ...drops.map((x) => {
                const it = ITEMS[x.item];
                const pct = x.chance !== undefined && x.chance < 1 ? ` ${Math.round(x.chance * 100)}%` : '';
                return el('span', { class: 'bst-drop', text: `${it.icon} ${it.name} ×${x.qty}${pct}` });
              }),
            ])
          : '',
      ]),
    ]);
  }
}

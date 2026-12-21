/**
 * Everything one class or ascension is, for the class tree (classPath.ts) and the awakening (classPicker.ts): look, role, lore,
 * strengths, weapons, resource, passive at the player's rank, skills with real numbers, upgrades of earlier skills, attributes.
 */
import {
  ATTR_IDS,
  ATTR_INFO,
  CLASSES,
  CLASS_TUNE,
  EQ_BASES,
  EQ_BASE_IDS,
  ITEMS,
  SKILLS,
  TIERS,
  eqId,
  rankPassiveMult,
  resourceOf,
  skillOf,
} from '../../../shared/index';
import type { AscensionDef, Attrs, ClassId, ClassPath, ClassSpec, ClassStage, ItemId, Look, PassiveDef, SkillId, Tier, WeaponCat } from '../../../shared/index';
import { el } from '../util/dom';
import './classTree.css';
import { fmt, minionLines, modLines, passiveLines, pct, resourceLines, skillFacts, summonPower } from './classText';
import { animatePreview } from './preview';
import { skillTip } from './skills';
import { stageMark, tierBadge } from './tier';
import { bindTip } from './tooltip';

export interface DetailView {
  /** Path ending in the shown class (the character's own way there, or the shortest one). */
  path: ClassPath;
  rank: Tier | null;
  look: Look;
  /** Learned levels, for the numbers of owned skills. */
  owned?: Partial<Record<SkillId, number>>;
}

const section = (title: string, kids: (Node | string | null)[], cls = ''): HTMLElement => el('section', { class: `cd-sec ${cls}` }, [el('h4', { text: title }), ...kids]);
const list = (items: string[], cls = ''): HTMLElement => el('ul', { class: `cd-list ${cls}` }, items.map((t) => el('li', { text: t })));

/** First weapon a class is made for, tier 1 (what the preview holds). */
export function previewWeapon(c: ClassSpec): ItemId | null {
  const w = c.weapons[0];
  return w ? eqId(w, 1) : (c.starter?.[0] ?? null);
}

/** Weapon kinds in words; a whole family is one phrase. */
export function weaponText(cats: readonly WeaponCat[]): string {
  return EQ_BASE_IDS.filter((b): b is WeaponCat => cats.includes(b as WeaponCat))
    .map((b) => `${EQ_BASES[b].icon} ${EQ_BASES[b].name}`)
    .join(', ');
}

/** The animated character in the outfit of `cls` (and an ascension); call the returned function to stop it. */
export function outfit(cls: ClassId, look: () => Look, asc: string | null = null): { root: HTMLElement; stop: () => void } {
  const canvas = el('canvas', { class: 'cd-canvas' });
  const c = CLASSES[cls];
  const root = el('div', { class: 'cd-stage' }, [canvas]);
  root.style.setProperty('--cls', c.color);
  return { root, stop: animatePreview(canvas, () => ({ cls, asc, look: look(), armor: null, held: previewWeapon(c), dir: 1 })) };
}

function attrChips(a: Partial<Attrs>, suffix = ''): HTMLElement[] {
  return ATTR_IDS.filter((k) => a[k]).map((k) => {
    const chip = el('span', { class: 'cd-attr' }, [`${ATTR_INFO[k].icon} ${ATTR_INFO[k].short} `, el('b', { text: `+${fmt(a[k]!)}${suffix}` })]);
    bindTip(chip, () => ({ title: `${ATTR_INFO[k].icon} ${ATTR_INFO[k].name}`, lines: [ATTR_INFO[k].desc] }));
    return chip;
  });
}

function passiveBox(p: PassiveDef, rank: Tier | null): (Node | string)[] {
  const k = rankPassiveMult(rank);
  const lines = passiveLines(p, k);
  return [
    el('div', { class: 'cd-lead' }, [el('span', { class: 'cd-ico', text: p.icon }), el('b', { text: p.name })]),
    el('p', { text: p.desc }),
    k > 1 && lines.length ? el('div', { class: 'cd-rank' }, [el('b', { text: `Ở bậc ${rank}: ` }), lines.join('; ')]) : '',
  ];
}

function skillRow(id: SkillId, v: DetailView): HTMLElement {
  const d = skillOf(id, v.path);
  const lv = v.owned?.[id] ?? 0;
  const res = resourceOf(v.path);
  const row = el('div', { class: `cd-skill${d.kind === 'ultimate' ? ' ult' : ''}` }, [
    el('span', { class: 'cd-ico', text: d.icon }),
    el('div', { class: 'cd-skill-main' }, [
      el('div', { class: 'cd-skill-h' }, [el('b', { text: d.name }), tierBadge(d.tier), el('small', { text: `${d.kind === 'ultimate' ? '★ Tuyệt kỹ · ' : ''}học từ cấp ${d.unlockLevel}${lv ? ` · đang cấp ${lv}` : ''}` })]),
      el('p', { text: d.desc }),
      el('div', { class: 'cd-facts', text: skillFacts(d, Math.max(1, lv), res).join(' · ') }),
      d.summon ? el('div', { class: 'cd-unit', text: minionLines(d.summon.unit, summonPower(Math.max(1, lv))).slice(1).join(' · ') }) : null,
    ]),
  ]);
  row.style.setProperty('--tier', TIERS[d.tier].color);
  bindTip(row, () => skillTip(d, lv));
  return row;
}

/** The body of the detail pane for a class. */
export function classDetail(id: ClassId, v: DetailView): HTMLElement {
  const c = CLASSES[id];
  const before = v.path.slice(0, -1);
  const own = resourceOf(v.path);
  const lowered = c.resourceMods ? [c.resourceMods.max ? `tối đa +${fmt(c.resourceMods.max)}` : '', ...modLines(c.resourceMods.per).map((t) => `${t} mỗi điểm`), ...(c.resourceMods.gain ? ['nhận điểm nhanh hơn'] : [])].filter(Boolean) : [];
  const ups = c.upgrades ?? [];
  const root = el('div', { class: 'cd' }, [
    el('p', { class: 'cd-desc', text: c.desc }),
    el('p', { class: 'cd-lore', text: c.lore }),
    el('div', { class: 'cd-duo' }, [section('Mạnh', [list(c.strengths, 'good')]), section('Yếu', [list(c.weaknesses, 'bad')])]),
    section('Vũ khí và đồ', [
      el('p', { text: weaponText(c.weapons) }),
      el('p', { class: 'muted', text: c.gear }),
      c.forbidden?.length ? el('p', { class: 'cd-warn', text: `Chỉ còn một nửa sát thương khi cầm: ${weaponText(c.forbidden)}` }) : null,
    ]),
    c.resource
      ? section('Cơ chế riêng', [el('div', { class: 'cd-lead', style: `color:${c.resource.color}` }, [el('span', { class: 'cd-ico', text: c.resource.icon }), el('b', { text: c.resource.name })]), el('p', { text: c.resource.desc }), list(resourceLines(own ?? c.resource))])
      : own
        ? section('Cơ chế riêng', [
            el('div', { class: 'cd-lead', style: `color:${own.color}` }, [el('span', { class: 'cd-ico', text: own.icon }), el('b', { text: own.name })]),
            el('p', { text: lowered.length ? `Giữ cơ chế cũ và mạnh hơn: ${lowered.join(', ')}.` : 'Giữ nguyên cơ chế của lớp trước.' }),
            list(resourceLines(own)),
          ])
        : null,
    section('Nội tại', passiveBox(c.passive, v.rank)),
    section(`Kỹ năng mới (${c.skills.length})`, c.skills.map((s) => skillRow(s, v))),
    CLASS_TUNE[c.id] ? el('p', { class: 'cd-note muted', text: `Cân bằng: khi đang là lớp này, kỹ năng và vật triệu hồi ${CLASS_TUNE[c.id] > 0 ? '+' : '−'}${Math.round(Math.abs(CLASS_TUNE[c.id]) * 100)}% sát thương.` }) : null,
    ups.length
      ? section('Nâng kỹ năng cũ', [
          el(
            'div',
            { class: 'cd-ups' },
            ups.map((u) => {
              const old = SKILLS[u.skill];
              const row = el('div', { class: 'cd-up' }, [el('span', { class: 'cd-ico', text: old.icon }), el('span', {}, [el('b', { text: old.name }), `: ${u.desc}`])]);
              bindTip(row, () => skillTip(skillOf(u.skill, v.path), v.owned?.[u.skill] ?? 0, [`Trước đó: ${skillFacts(skillOf(u.skill, before), Math.max(1, v.owned?.[u.skill] ?? 1)).join(' · ')}`]));
              return row;
            }),
          ),
        ])
      : null,
    section('Chỉ số', [
      el('div', { class: 'cd-attrs' }, attrChips(c.attrs)),
      el('div', { class: 'cd-attrs' }, [el('small', { class: 'muted', text: 'Mỗi cấp:' }), ...attrChips(c.growth)]),
    ]),
    c.starter?.length || c.starts.length
      ? section('Nhận ngay khi thành lớp này', [
          el('p', {
            text: [
              ...c.starts.map((s) => `${SKILLS[s].icon} ${SKILLS[s].name}`),
              ...(c.starter ?? []).map((i) => `${ITEMS[i].icon} ${ITEMS[i].name}`),
              c.starterArrows ? `${c.starterArrows} ${ITEMS.arrow.icon}` : '',
            ]
              .filter(Boolean)
              .join(', '),
          }),
        ])
      : null,
  ]);
  root.style.setProperty('--cls', c.color);
  return root;
}

/** The body of the detail pane for an ascension. */
export function ascensionDetail(a: AscensionDef, cls: ClassSpec | null): HTMLElement {
  return el('div', { class: 'cd' }, [
    el('p', { class: 'cd-desc', text: `Giữ nguyên lớp${cls ? ` ${cls.name}` : ''}, mọi kỹ năng và cơ chế; thêm danh hiệu và một sức mạnh.` }),
    section('Sức mạnh', [el('div', { class: 'cd-lead' }, [el('span', { class: 'cd-ico', text: a.passive.icon }), el('b', { text: a.passive.name })]), el('p', { text: a.desc })]),
    a.ultimate
      ? section('Tuyệt kỹ', [el('p', { text: `Tuyệt kỹ đầu tiên trên thanh: ${[a.ultimate.mult ? `mạnh ×${fmt(a.ultimate.mult)}` : '', a.ultimate.cd ? `hồi chiêu ${a.ultimate.cd < 1 ? '−' : '+'}${pct(Math.abs(1 - a.ultimate.cd))}` : ''].filter(Boolean).join(', ')}.` })])
      : null,
    section('Chỉ số', [el('div', { class: 'cd-attrs' }, attrChips(a.attrs))]),
  ]);
}

/** Icon, name, English name, role and stage of the shown node. */
export function detailHead(icon: string, name: string, sub: string, stage: ClassStage, color: string): HTMLElement {
  const h = el('div', { class: 'cd-head' }, [
    el('span', { class: 'cd-head-ico', text: icon }),
    el('div', {}, [el('h3', { text: name }), el('div', { class: 'cd-sub', text: sub }), stageMark(stage)]),
  ]);
  h.style.setProperty('--cls', color);
  return h;
}

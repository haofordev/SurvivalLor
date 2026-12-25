/**
 * Quests of the civilizations (texts: raceQuestData.ts) bound to real places. Pure: same atlas and seed, same list.
 * Ids "fq_<faction>_<key>" (regional), "fq_<f>_s1..5" (the capital's storyline, given by the ruler), "fq_<f>_envoy" (way back from a bad
 * reputation, outside the walls), "fq_ally_<a>_<b>" (given by a, turned in to b), "fq_war_<a>_<b>" (either envoy takes it: the choice).
 * They never use the q<n> counter: a world saved without them gets the missing ones at load (quests.ts).
 * A goal whose place or monster does not exist in this world uses Goal.or, else the quest is left out.
 */
import {
  EQ_FAMILIES, FACTIONS, FACTION_ORDER, FOLK_GOODS, LAYERS, LORE_STORY_END, LORE_STORY_START, MONSTERS, OUTLAWS, START_FAUNA, ZONES, ZONE_BOSS_KIND, ZONE_FAUNA, ZONE_ORDER,
  layerOfZone, npcHash, pairKey, planItem, traderBasePrice, xpLevelMult, zoneAt, zoneMaterialPrice, zonedMap,
  type BlueprintId, type EqTier, type FactionId, type ItemId, type MapLocation, type MonsterKind, type NpcRole, type OutlawId, type QuestDef, type QuestKind, type ZoneId,
} from '../../shared/index';
import type { Atlas, NpcSite } from './atlasTypes';
import { directionText, outdoorSpot } from './explore';
import { KIND_MULT, NO_VISIT } from './quests';
import { ALLY_QUESTS, CONFLICT_QUESTS, ENVOY_QUESTS, FOLK_QUESTS, SAGAS, type Goal } from './raceQuestData';
import { itemLabel } from './util';

/** Reputation paid by tier; the storyline's steps and its last one. */
export const FOLK_REP = [0, 25, 30, 40] as const;
export const SAGA_REP = 40;
export const SAGA_END_REP = 80;
export const ENVOY_REP = 60;
export const ALLY_REP = 25;
export const WAR_REP = { win: 40, lose: -30 } as const;
/** Tension of the pair: taking sides heats it, carrying letters between rivals cools it. */
export const WAR_TENSION = 8;
export const LETTER_TENSION = -8;
const SAGA_TIERS = [1, 1, 2, 2, 3] as const;
/** What asked goods are worth is paid back, and a little more. */
const GOODS_PAY = 1.3;

/** What a goal became: the parts of the QuestDef it decides. */
interface Bound extends Pick<QuestDef, 'kind' | 'title' | 'text' | 'count' | 'target' | 'item' | 'monster' | 'kinds' | 'mob' | 'zone' | 'to'> {
  /** Zone the work is done in. */
  at: ZoneId;
  /** Worth of the goods that are handed over. */
  worth?: number;
}

export function raceQuests(atlas: Atlas, seed: number, w = 0, h = 0): QuestDef[] {
  if (!zonedMap(w, h)) return [];
  const peopleOf = (n: NpcSite): FactionId | undefined => n.faction ?? atlas.locationById.get(n.loc)?.faction;
  const folk = new Map<FactionId, NpcSite[]>(FACTION_ORDER.map((f) => [f, []]));
  for (const n of atlas.npcs) {
    const f = peopleOf(n);
    if (f) folk.get(f)!.push(n);
  }
  if (![...folk.values()].some((l) => l.length)) return [];

  const zoneOf = (o: { x: number; y: number }): ZoneId => zoneAt(o.x + 0.5, o.y + 0.5, w, h);
  const roll = (key: string) => npcHash(`${seed}|${key}`);
  const inZone = <T extends { x: number; y: number }>(list: T[]) => {
    const m = new Map<ZoneId, T[]>();
    for (const o of list) {
      const z = zoneOf(o);
      if (!m.has(z)) m.set(z, []);
      m.get(z)!.push(o);
    }
    return m;
  };
  const hidden = inZone(atlas.locations.filter((l) => l.hidden && l.kind !== 'zone_boss' && l.kind !== 'district' && !NO_VISIT.has(l.kind)));
  const homes = inZone(atlas.locations.filter((l) => l.friendly && l.kind !== 'dock'));
  const lairs = inZone(atlas.lairs.filter((l) => !l.story));
  const notes = inZone(
    atlas.notes
      .filter((n) => n.lore !== LORE_STORY_START && n.lore !== LORE_STORY_END && !NO_VISIT.has(atlas.locationById.get(n.loc ?? '')?.kind ?? ''))
      .map((n) => ({ ...n, ...outdoorSpot(atlas, n) })),
  );
  /** Kinds that spawn somewhere by themselves. */
  const wild = new Map<MonsterKind, ZoneId[]>();
  const faunaOf = (z: ZoneId) => (z === 'start' ? START_FAUNA : (ZONE_FAUNA[z] ?? [])).filter((e) => MONSTERS[e.kind]);
  for (const z of ZONE_ORDER) for (const e of faunaOf(z)) wild.set(e.kind, [...(wild.get(e.kind) ?? []), z]);

  /** Places already used, so that two quests do not send to the same one while others are left. */
  const used = new Map<string, number>();
  const pick = <T extends { id: string }>(list: T[] | undefined, key: string): T | undefined => {
    if (!list?.length) return undefined;
    const least = Math.min(...list.map((o) => used.get(o.id) ?? 0));
    const free = list.filter((o) => (used.get(o.id) ?? 0) === least);
    const o = free[roll(key) % free.length]!;
    used.set(o.id, least + 1);
    return o;
  };

  /** Quests per NPC: the work is spread over the people of a settlement. */
  const load = new Map<string, number>();
  const giverFor = (f: FactionId, zone: ZoneId | undefined, by: NpcRole[], key: string): NpcSite | undefined => {
    const all = folk.get(f)!.filter((n) => !n.ruler && !n.envoy);
    const near = zone ? all.filter((n) => zoneOf(n) === zone) : [];
    const list = near.length ? near : all;
    const free = (l: NpcSite[]) => [...l].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || (roll(key + a.id) % 1000) - (roll(key + b.id) % 1000))[0];
    for (const roles of [by, ['quest', 'elder'] as NpcRole[]]) {
      const n = free(list.filter((x) => roles.includes(x.role)));
      if (n) return n;
    }
    return free(list);
  };
  const ruler = (f: FactionId) => folk.get(f)!.find((n) => n.ruler);
  const envoy = (f: FactionId) => folk.get(f)!.find((n) => n.envoy) ?? ruler(f);
  const nameOf = (n: NpcSite) => atlas.locationById.get(n.loc)?.name ?? '';

  const bind = (goal: Goal, f: FactionId, from: NpcSite, key: string): Bound | null => {
    const zone = typeof goal.z === 'string' ? goal.z : FACTIONS[f].zones[goal.z ?? 0] ?? FACTIONS[f].zones[0]!;
    const spot = (n: NpcSite) => atlas.locationById.get(n.loc) ?? n;
    const make = (kind: QuestKind, count: number, more: Partial<Bound>, words: Record<string, string> = {}): Bound => {
      const say = (s: string) => s.replace(/\{(\w+)\}/g, (all, k: string) => ({ n: String(count), ...words })[k] ?? all);
      // A monster's name may start a sentence.
      const text = say(goal.x).replace(/(^|[.!?] )(\p{Ll})/gu, (_, dot: string, c: string) => dot + c.toUpperCase());
      return { kind, count, at: zone, title: say(goal.t), text, ...more };
    };
    const where = (o: { name: string; x: number; y: number }) => {
      const a = spot(from);
      return { place: o.name, dir: directionText(a.x, a.y, o.x, o.y) };
    };
    const kill = (kinds: MonsterKind[], name: string, z: ZoneId | undefined) => make('kill', goal.n ?? 10, { kinds, mob: name, ...(z ? { zone: z, at: z } : {}) }, { mob: name });
    const fauna = (): Bound | null => {
      const list = faunaOf(zone).filter((e) => e.w >= 1 && !e.time && !MONSTERS[e.kind].rare);
      if (!list.length) return null;
      const m = list[roll(key) % list.length]!.kind;
      return kill([m], MONSTERS[m].name.toLowerCase(), zone);
    };
    const bring = (item: ItemId | null | undefined, worth?: number): Bound | null => {
      if (!item) return null;
      const n = goal.n ?? 10;
      return make('bring', n, { item, worth: (worth ?? traderBasePrice(item) ?? 0) * n * GOODS_PAY }, { what: itemLabel(item, n) });
    };
    const bound = (): Bound | null => {
      switch (goal.k) {
        case 'outlaw': {
          const id = goal.mob ?? (Object.keys(OUTLAWS) as OutlawId[]).find((o) => OUTLAWS[o].of === f && o !== 'bandits');
          const kinds = id ? OUTLAWS[id].kinds.filter((k) => wild.has(k)) : [];
          if (!id || !kinds.length) return fauna();
          // Tell where they roam: the asked zone when they live there, else the lowest one that has them.
          const zones = kinds.flatMap((k) => wild.get(k)!);
          const at = zones.includes(zone) ? zone : [...zones].sort((a, b) => ZONES[a].min - ZONES[b].min)[0]!;
          return { ...kill(kinds, OUTLAWS[id].name, undefined), at };
        }
        case 'fauna':
          return fauna();
        case 'material':
          return bring(ZONES[zone].material, zoneMaterialPrice(zone));
        case 'bring':
          return bring(goal.item);
        case 'goods':
          return bring(FOLK_GOODS[goal.of ?? f][0]);
        case 'hidden': {
          const l = pick(hidden.get(zone), key);
          return l ? make('visit', 1, { target: l.id }, where(l)) : null;
        }
        case 'lair': {
          const l = pick(lairs.get(zone), key);
          return l ? make('clear_lair', 1, { target: l.id }, where(l)) : null;
        }
        case 'note': {
          const n = pick(notes.get(zone), key);
          const l = n && atlas.locationById.get(n.loc ?? '');
          return n ? make('read_note', 1, { target: n.id }, where({ name: l?.name ?? 'một nơi', x: n.x, y: n.y })) : null;
        }
        case 'repair': {
          const own = homes.get(zone)?.filter((l) => l.id !== from.loc);
          const l = pick(own?.length ? own : hidden.get(zone)?.filter((o) => !o.hostile), key);
          if (!l || !goal.item) return null;
          const n = goal.n ?? 20;
          return make('repair', n, { target: l.id, item: goal.item, worth: (traderBasePrice(goal.item) ?? 0) * n * GOODS_PAY }, { ...where(l), what: itemLabel(goal.item, n) });
        }
        case 'boss': {
          const l = atlas.locations.find((o) => o.kind === 'zone_boss' && zoneOf(o) === zone);
          const b = ZONES[zone].boss;
          if (!l || !b || zone === 'start') return null;
          return make('kill', 1, { target: l.id, monster: ZONE_BOSS_KIND[zone], zone }, { ...where(l), boss: b });
        }
        case 'deliver': {
          const away = folk.get(goal.of ?? f)!.filter((n) => n.loc !== from.loc);
          const head = away.filter((n) => n.role === 'elder' || n.role === 'quest');
          const to = goal.of ? envoy(goal.of) : (head.length ? head : away)[roll(key) % (head.length || away.length || 1)] ?? envoy(FACTIONS[f].ally[0] ?? 'kingdom');
          return to ? make('deliver', 1, { to: to.id, at: zoneOf(spot(to)) }, { to: to.name, toloc: nameOf(to) }) : null;
        }
      }
    };
    return bound() ?? (goal.or ? bind(goal.or, f, from, key) : null);
  };

  const out: QuestDef[] = [];
  const put = (id: string, giver: NpcSite, b: Bound, tier: 1 | 2 | 3, more: Partial<QuestDef>, mult = 1, extra: QuestDef['reward']['items'] = {}): QuestDef => {
    const { at, worth = 0, ...def } = b;
    const z = ZONES[at];
    const lv = Math.round(z.min + ((z.max - z.min) * (tier - 1)) / 2);
    const d = Math.max(1, Math.min(5, Math.round(lv / 20) + tier - 1));
    const k = KIND_MULT[b.kind] * xpLevelMult(lv) * mult;
    const items: Partial<Record<ItemId, number>> = { ...extra };
    if (tier >= 2 && (b.kind === 'kill' || b.kind === 'clear_lair') && lv >= 10) {
      items[planItem(EQ_FAMILIES[roll(`${id}|plan`) % EQ_FAMILIES.length]!, Math.max(3, Math.min(10, Math.round(lv / 10))) as EqTier)] = 1;
    }
    const q: QuestDef = {
      id, giver: giver.id, ...def,
      reward: { xp: Math.round((50 + 45 * d) * k), coins: Math.round((10 + 12 * d) * k + worth), ...(Object.keys(items).length ? { items } : {}) },
      ...(z.gate ? { minLv: z.gate } : {}),
      ...more,
    };
    out.push(q);
    load.set(giver.id, (load.get(giver.id) ?? 0) + 1);
    return q;
  };
  const rivals = (a: FactionId, b: FactionId | undefined) => !!b && (FACTIONS[a].rival.includes(b) || FACTIONS[b].rival.includes(a));

  for (const f of FACTION_ORDER) {
    // ---- Regional quests.
    FOLK_QUESTS[f].forEach((q, i) => {
      // Every third one without a zone of its own is asked in the village next to the capital.
      const zone = typeof q.z === 'string' ? q.z : FACTIONS[f].zones[q.z ?? 0];
      const id = `fq_${f}_${q.key}`;
      const giver = giverFor(f, zone, q.by, `${id}${i}`);
      const b = giver && bind(q, f, giver, id);
      if (giver && b) put(id, giver, b, q.tier, { faction: f, tier: q.tier, rep: { [f]: FOLK_REP[q.tier] } });
    });

    // ---- The storyline of the capital.
    const king = ruler(f);
    const saga = SAGAS[f];
    if (king && saga) {
      const bound = saga.steps.map((g, i) => bind(g, f, king, `fq_${f}_s${i + 1}`));
      const last = bound.reduce((n, b, i) => (b ? i : n), -1);
      let prev: string | undefined;
      bound.forEach((b, i) => {
        if (!b) return;
        const end = i === last;
        const of = saga.steps[i]!.of;
        const q = put(`fq_${f}_s${i + 1}`, king, b, SAGA_TIERS[i] ?? 3, {
          faction: f, tier: SAGA_TIERS[i] ?? 3, saga: saga.name, free: true, rep: { [f]: end ? SAGA_END_REP : SAGA_REP },
          ...(prev ? { after: prev } : {}),
          ...(b.kind === 'deliver' && rivals(f, of) ? { tension: { pair: pairKey(f, of!), by: LETTER_TENSION } } : {}),
        }, end ? 3 : 1.5, end ? { relic: 2 } : {});
        const book: BlueprintId | null = end ? `folk_${f}_2` : i === 2 ? `folk_${f}_1` : null;
        if (book) q.reward.blueprints = [book];
        prev = q.id;
      });
    }

    // ---- The envoy: the way back.
    const env = folk.get(f)!.find((n) => n.envoy);
    const e = ENVOY_QUESTS[f];
    if (env && e) {
      const b = bind({ k: 'bring', t: e.t, x: e.x, item: e.item, n: e.n }, f, env, `fq_${f}_envoy`);
      if (b) put(`fq_${f}_envoy`, env, b, 1, { faction: f, tier: 0, free: true, again: true, rep: { [f]: ENVOY_REP } });
    }
  }

  const gateOf = (...n: NpcSite[]) => Math.max(...n.map((x) => ZONES[zoneOf(atlas.locationById.get(x.loc) ?? x)].gate));

  for (const { a, b, goal } of ALLY_QUESTS) {
    const id = `fq_ally_${a}_${b}`;
    const giver = giverFor(a, FACTIONS[a].zones[0], ['quest', 'trader', 'elder'], id);
    const to = envoy(b);
    const g = giver && to && bind(goal, a, giver, id);
    if (!giver || !to || !g) continue;
    const text = g.text.replaceAll('{to}', to.name).replaceAll('{toloc}', nameOf(to));
    put(id, giver, { ...g, text, to: to.id, at: zoneOf(atlas.locationById.get(to.loc) ?? to) }, 2, { faction: a, tier: 2, rep: { [a]: ALLY_REP, [b]: ALLY_REP }, minLv: gateOf(giver, to) }, 1.3);
  }

  for (const c of CONFLICT_QUESTS) {
    const id = `fq_war_${c.a}_${c.b}`;
    const [ea, eb] = [envoy(c.a), envoy(c.b)];
    const g = ea && eb && bind(c.goal, c.a, ea, id);
    if (!ea || !eb || !g) continue;
    put(id, ea, g, 2, {
      sides: [
        { npc: ea.id, faction: c.a, text: c.ax, rep: { [c.a]: WAR_REP.win, [c.b]: WAR_REP.lose } },
        { npc: eb.id, faction: c.b, text: c.bx, rep: { [c.b]: WAR_REP.win, [c.a]: WAR_REP.lose } },
      ],
      tension: { pair: pairKey(c.a, c.b), by: WAR_TENSION }, minLv: Math.max(gateOf(ea, eb), ZONES[g.at].gate),
    }, 1.5);
  }

  // Outlaws roam a zone the text does not name: add it, with its layer.
  for (const q of out) {
    if (q.kind !== 'kill' || q.zone || q.target || !q.kinds) continue;
    const zones = [...new Set(q.kinds.flatMap((k) => wild.get(k) ?? []))].slice(0, 3);
    if (zones.length) q.text += ` Chúng hay lảng vảng ở ${zones.map((z) => `${ZONES[z].icon} ${ZONES[z].name}${layerOfZone(z) === 'surface' ? '' : ` (${LAYERS[layerOfZone(z)].name})`}`).join(', ')}.`;
  }
  return out;
}

/** The place an NPC is met at. */
export const homeOf = (atlas: Atlas, npc: string): MapLocation | undefined => atlas.locationById.get(atlas.npcs.find((n) => n.id === npc)?.loc ?? '');

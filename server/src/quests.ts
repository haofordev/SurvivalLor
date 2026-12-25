/**
 * Side quests and the radio story chain (atlas 2026-12-18, shared/atlas.ts "SIDE QUESTS"; agent N).
 *
 * GENERATION (generateQuests, deterministic from the atlas and the seed; saved as the world extra `quests` so later
 * atlas tweaks never shift ids under saved progress):
 * - Every friendly settlement with an NPC gets 3–5 quests (QUESTS_MIN..QUESTS_MAX) from templates bound to real places
 *   near it (within TEMPLATE_RANGE tiles): kill monsters near the nearest hostile place, clear the nearest active lair,
 *   bring an item the settlement's region lacks, visit a hidden place (its direction is in the text; it is revealed on
 *   accept), repair the nearest broken bridge, read a specific note. The giver is the settlement's quest NPC (else
 *   elder, scout, medic, smith, trader). From the third quest of a settlement on, each needs the previous one (`after`).
 * - Rewards scale with the danger d of the target (1..5): xp (50 + 45·d) and coins (10 + 12·d), × a kind factor
 *   (KIND_MULT) × xpLevelMult(questLevel(d)); quests without other items: QUEST_PLAN_CHANCE of a tier 3–4 smithing plan. Extras: kill +2 bandages, clear_lair d ≥ 3 +1 medicine, visit 30% an Old map, clear_lair / repair_bridge
 *   50% a random tier-2 blueprint, kill / read_note 30% the reveal of a nearby hidden place. The boat blueprint is the
 *   reward of the first repair_bridge (else visit) quest of a riverlands settlement (else of the first such quest).
 * - The radio story chain (story: true) at the radio tower's NPC: read the operator's log (LORE_STORY_START) → visit the
 *   hospital → clear the hospital story lair (its claim gives the lab key card, lairs.ts) → enter the research lab
 *   (stand inside one of its buildings: only possible with the key card) → read the final report (LORE_STORY_END) → big
 *   reward (STORY_FINAL_* plus STORY_FINAL_ESSENCE essence: QuestDef.reward has no essence field).
 *
 * - Personal requests (minRel, ids "pq_…"): personalQuests.ts. Civilizations (ids "fq_…"): raceQuests.ts; their places get none of the
 *   settlement templates.
 *
 * PROGRESS (Player.quests, Player.questsDone, saved): counts after accepting.
 * - kill: onKill (combat.ts) within the target location's r + KILL_NEAR tiles (any monster unless `monster` is set).
 * - clear_lair: done when the player is ELIGIBLE for that lair's reward (LairState claimable / claimed; eligibility
 *   from before accepting counts too) or onLairCleared lists them. A lair cleared without the player: the offer is
 *   hidden (an accepted one stays until abandoned).
 * - bring: items held (taken on turn-in). visit: position check once a second. repair_bridge: the bridge is repaired
 *   (by anyone; offers of repaired bridges are hidden). read_note: noteRead of that note after accepting.
 * - At most QUEST_MAX_ACTIVE active side quests (story quests do not count). Accept / turn in at the giver
 *   (NPC_TALK_RANGE), abandon anywhere.
 */
import {
  EQ_FAMILIES,
  planItem,
  questLevel,
  xpLevelMult,
  BLUEPRINTS,
  FACTIONS,
  LORE_STORY_END,
  LORE_STORY_START,
  NPC_TALK_RANGE,
  QUEST_MAX_ACTIVE,
  addItem,
  countItem,
  removeItem,
  type BlueprintId,
  type FactionId,
  type ItemId,
  type MapLocation,
  type MonsterKind,
  type NpcRole,
  type QuestDef,
  type QuestKind,
  type QuestView,
  type RegionId,
  type ZoneId,
  ZONES,
  zoneAt,
  zonedMap,
  ZONE_BOSS_KIND,
  parseRoom,
} from '../../shared/index';
import type { Atlas, NpcSite } from './atlasTypes';
import { atlasOf, directionText, lairsOf, outdoorSpot } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import { NPC_RANGE_SLACK } from './npcs';
import { personalQuests } from './personalQuests';
import { raceQuests } from './raceQuests';
import { SAGAS } from './raceQuestData';
import type { Player } from './players';
import { learnBlueprint } from './survival';
import { itemLabel } from './util';
import { giveXp } from './xp';

export const QUESTS_MIN = 3;
export const QUESTS_MAX = 5;
/** Reputation with the giver's people for an ordinary side quest (quests of a faction bring their own). */
export const SIDE_QUEST_REP = 10;
/** Targets farther than this (tiles) from the settlement are not used. */
export const TEMPLATE_RANGE = 130;
/** Kill quests count kills within the target location's r + this. */
export const KILL_NEAR = 10;
/** Visit quests: within the location's r + this (labs: inside one of their buildings). */
export const VISIT_MARGIN = 2;
export const STORY_FINAL_XP = 1500;
export const STORY_FINAL_COINS = 300;
export const STORY_FINAL_ESSENCE = 3;
export const KIND_MULT: Record<QuestKind, number> = { kill: 1, clear_lair: 1.6, bring: 0.8, visit: 0.8, repair_bridge: 1.2, read_note: 0.6, deliver: 0.8, repair: 1 };
const GIVER_ORDER: NpcRole[] = ['quest', 'elder', 'scout', 'medic', 'smith', 'trader'];
/** What a settlement asks for, by its region (what that region lacks). */
const BRING_BY_REGION: Record<RegionId, { item: ItemId; count: number }[]> = {
  forest: [{ item: 'iron_ore', count: 20 }, { item: 'stone', count: 30 }],
  mountain: [{ item: 'wood', count: 30 }, { item: 'herb', count: 10 }],
  riverlands: [{ item: 'iron_ore', count: 20 }, { item: 'stone', count: 30 }],
  grassland: [{ item: 'wood', count: 30 }, { item: 'iron_ore', count: 20 }],
  city: [{ item: 'herb', count: 12 }, { item: 'wood', count: 30 }, { item: 'fish_raw', count: 8 }],
  wild: [{ item: 'wood', count: 30 }, { item: 'herb', count: 10 }],
};
/** Visit quests never target these (they need a boat or a key card; the lab is the story's). */
export const NO_VISIT = new Set(['island', 'lab']);
const TICK_SEC = 1;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Draft {
  kind: QuestKind;
  title: string;
  text: string;
  target?: string;
  monster?: MonsterKind;
  item?: ItemId;
  count: number;
  d: number;
  boatOk?: boolean;
  /** Zone outpost quests (rework phase 5): the zone, and the content level of the reward (instead of questLevel(d)). */
  zone?: ZoneId;
  lv?: number;
}

/** Zone outpost quests (rework phase 5): kills in the zone, units of its material. */
export const ZONE_QUEST_KILLS = 15;
export const ZONE_QUEST_MATERIAL = 15;

/** The 3 quests of the outpost `loc` of zone `zone`: hunt in the zone, gather its material, beat its boss (or clear a lair there). */
function zoneDrafts(atlas: Atlas, loc: MapLocation, zone: ZoneId, w: number, h: number): Draft[] {
  const z = ZONES[zone];
  const lv = Math.round((z.min + z.max) / 2);
  const d = Math.max(1, Math.min(5, Math.round(lv / 20)));
  const out: Draft[] = [
    {
      kind: 'kill', count: ZONE_QUEST_KILLS, d, zone, lv,
      title: `Săn quái ${z.name}`,
      text: `Quái ở ${z.icon} ${z.name} ngày càng đông, tiền đồn sắp không giữ nổi. Hạ ${ZONE_QUEST_KILLS} con quái bất kỳ trong vùng này.`,
    },
  ];
  if (z.material) {
    out.push({
      kind: 'bring', item: z.material, count: ZONE_QUEST_MATERIAL, d, zone, lv,
      title: `Thu ${itemLabel(z.material, ZONE_QUEST_MATERIAL)}`,
      text: `Thợ ở tiền đồn cần ${itemLabel(z.material, ZONE_QUEST_MATERIAL)} để gia cố. Khai thác trong vùng rồi mang về đây.`,
    });
  }
  const arena = atlas.locations.find((l) => l.kind === 'zone_boss' && zoneAt(l.x, l.y, w, h) === zone);
  if (arena && z.boss) {
    out.push({
      kind: 'kill', target: arena.id, monster: zone === 'start' ? 'nest_lord' : ZONE_BOSS_KIND[zone], count: 1, d: Math.min(5, d + 1), zone, lv: z.max,
      title: `Hạ ${z.boss}`,
      text: `${z.boss} canh giữ ${arena.name} (${directionText(loc.x, loc.y, arena.x, arena.y)}). Góp sức hạ nó, cả vùng sẽ được yên vài canh giờ.`,
    });
  } else {
    const lair = atlas.lairs.filter((l) => zoneAt(l.x, l.y, w, h) === zone).sort((a, b) => Math.hypot(a.x - loc.x, a.y - loc.y) - Math.hypot(b.x - loc.x, b.y - loc.y))[0];
    if (lair) {
      out.push({
        kind: 'clear_lair', target: lair.id, count: 1, d: Math.max(1, Math.min(5, lair.danger)), zone, lv: z.max,
        title: `Phá ${lair.name}`,
        text: `${lair.name} (${directionText(loc.x, loc.y, lair.x, lair.y)}) là ổ quái lớn nhất vùng. Vào trong và dọn sạch nó.`,
      });
    }
  }
  return out;
}

/** Generates every quest of a world (pure: same atlas and seed, same list). */
/** Chance of a smithing plan on a side quest without other items. */
const QUEST_PLAN_CHANCE = 0.5;

export function generateQuests(atlas: Atlas, seed: number, mapW = 0, mapH = 0): QuestDef[] {
  const out: QuestDef[] = [];
  let n = 1;
  const nextId = () => `q${n++}`;
  const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
  const locName = (id: string | null | undefined) => (id ? atlas.locationById.get(id)?.name : undefined);
  const tier2 = (Object.values(BLUEPRINTS) as { id: BlueprintId; tier: number }[]).filter((b) => b.tier === 2 && b.id !== 'boat').map((b) => b.id);
  const tier3 = (Object.values(BLUEPRINTS) as { id: BlueprintId; tier: number }[]).filter((b) => b.tier === 3).map((b) => b.id);
  const npcsAt = (loc: string) => atlas.npcs.filter((x) => x.loc === loc);

  // ---- The radio story chain.
  const radio = atlas.npcs.find((x) => x.role === 'radio');
  if (radio) {
    const rng = rng32(seed ^ 0x5eed);
    const steps: Omit<QuestDef, 'id' | 'giver' | 'reward' | 'after' | 'story'>[] = [];
    const logNote = atlas.notes.find((x) => x.lore === LORE_STORY_START);
    if (logNote) {
      steps.push({
        kind: 'read_note', target: logNote.id, count: 1, title: 'Tín hiệu lạ',
        text: 'Sổ trực đài của tôi nằm đâu đó quanh trạm. Đọc đi, rồi bạn sẽ hiểu vì sao tôi không ngủ được. Xong thì quay lại đây.',
      });
    }
    const hospital = atlas.locations.find((l) => l.kind === 'hospital');
    if (hospital) {
      steps.push({
        kind: 'visit', target: hospital.id, count: 1, title: 'Nguồn tín hiệu',
        text: `Tín hiệu lặp lại từ ${hospital.name}, ${directionText(radio.x, radio.y, hospital.x, hospital.y)}. Tới đó xem có gì, rồi báo lại cho tôi.`,
      });
    }
    const storyLair = atlas.lairs.find((l) => l.story);
    if (storyLair) {
      steps.push({
        kind: 'clear_lair', target: storyLair.id, count: 1, title: 'Tầng hầm bệnh viện',
        text: `Thứ phát tín hiệu nằm sau cánh cửa khóa của phòng thí nghiệm. Thẻ từ chắc còn dưới ${storyLair.name}, nơi bầy quái làm ổ. Dọn sạch ổ đó và nhận phần thưởng ở lối vào: thẻ từ nằm trong đó.`,
      });
    }
    const lab = atlas.locations.find((l) => l.kind === 'lab');
    if (lab) {
      steps.push({
        kind: 'visit', target: lab.id, count: 1, title: 'Cánh cửa khóa',
        text: `Dùng thẻ từ mở cửa ${lab.name}, ${directionText(radio.x, radio.y, lab.x, lab.y)}. Vào được bên trong thì báo cho tôi.`,
      });
    }
    const final = atlas.notes.find((x) => x.lore === LORE_STORY_END);
    if (final) {
      steps.push({
        kind: 'read_note', target: final.id, count: 1, title: 'Sự thật',
        text: 'Trong phòng thí nghiệm phải có báo cáo cuối cùng của dự án. Đọc nó, rồi về kể cho tôi nghe mọi chuyện.',
      });
    }
    let prev: string | undefined;
    steps.forEach((st, i) => {
      const last = i === steps.length - 1;
      const id = nextId();
      const reward: QuestDef['reward'] = last
        ? { xp: STORY_FINAL_XP, coins: STORY_FINAL_COINS, items: { relic: 2 }, ...(tier3.length ? { blueprints: [tier3[Math.floor(rng() * tier3.length)]!] } : {}) }
        : { xp: 120 + 80 * i, coins: 30 + 20 * i };
      if (st.kind === 'clear_lair') reward.items = { medicine: 2, bandage: 4 };
      out.push({ id, giver: radio.id, ...st, reward, ...(prev ? { after: prev } : {}), story: true });
      prev = id;
    });
  }

  // ---- Side quests of the friendly settlements.
  const notes = atlas.notes.map((x) => ({ ...x, ...outdoorSpot(atlas, x) }));
  const settlements = atlas.locations.filter((l) => l.friendly);
  const boatAssigned = { done: false };
  const boatFallback: QuestDef[] = [];
  for (const loc of settlements) {
    const giver = GIVER_ORDER.map((r) => npcsAt(loc.id).find((x) => x.role === r)).find(Boolean);
    if (!giver) continue;
    const rng = rng32(seed ^ hashStr(loc.id));
    // Rework phase 5: on the zoned map a settlement only sends people to places of its own zone (no gate in between).
    const zoned = zonedMap(mapW, mapH);
    const homeZone = zoned ? zoneAt(loc.x + 0.5, loc.y + 0.5, mapW, mapH) : null;
    const near = <T extends { x: number; y: number }>(list: T[]): T[] =>
      list
        .filter((o) => dist(o.x, o.y, loc.x, loc.y) <= TEMPLATE_RANGE && (!homeZone || zoneAt(o.x + 0.5, o.y + 0.5, mapW, mapH) === homeZone))
        .sort((a, b) => dist(a.x, a.y, loc.x, loc.y) - dist(b.x, b.y, loc.x, loc.y));
    const dir = (x: number, y: number) => directionText(loc.x, loc.y, x, y);
    const drafts: Draft[] = [];
    // Rework phase 5: a zone outpost gives its 3 zone quests, in order, none of the settlement templates.
    if (loc.kind === 'outpost' && zonedMap(mapW, mapH)) {
      const zone = zoneAt(loc.x, loc.y, mapW, mapH);
      let prevZ: string | undefined;
      zoneDrafts(atlas, loc, zone, mapW, mapH).forEach((dr, i) => {
        const k = KIND_MULT[dr.kind] * xpLevelMult(dr.lv ?? questLevel(dr.d));
        const reward: QuestDef['reward'] = { xp: Math.round((50 + 45 * dr.d) * k), coins: Math.round((10 + 12 * dr.d) * k) };
        if (dr.kind === 'kill' && !dr.monster) reward.items = { bandage: 3 };
        if (dr.kind !== 'bring') {
          const tier = Math.max(3, Math.min(10, Math.round((dr.lv ?? 10) / 10))) as 3;
          reward.items = { ...(reward.items ?? {}), [planItem(EQ_FAMILIES[Math.floor(rng() * EQ_FAMILIES.length)]!, tier)]: 1 };
        }
        const q: QuestDef = {
          id: nextId(), giver: giver.id, title: dr.title, text: dr.text, kind: dr.kind,
          ...(dr.target ? { target: dr.target } : {}),
          ...(dr.monster ? { monster: dr.monster } : {}),
          ...(dr.item ? { item: dr.item } : {}),
          count: dr.count, reward, zone,
          ...(loc.faction ? { faction: loc.faction } : {}),
          ...(i >= 2 && prevZ ? { after: prevZ } : {}),
        };
        out.push(q);
        prevZ = q.id;
      });
      continue;
    }

    if (zoned && loc.faction && loc.faction !== 'kingdom') continue; // raceQuests.ts

    const hostile = near(atlas.locations.filter((l) => l.id !== loc.id && !l.friendly && (l.hostile || l.danger >= 2)))[0];
    if (hostile) {
      const d = Math.max(1, Math.min(5, hostile.danger));
      const monster: MonsterKind | undefined = hostile.kind === 'district' || hostile.kind === 'city' || hostile.kind === 'hospital' ? 'zombie' : undefined;
      const count = 6 + 2 * d;
      drafts.push({
        kind: 'kill', target: hostile.id, monster, count, d,
        title: `Dọn đường tới ${hostile.name}`,
        text: `Quái quanh ${hostile.name} (${dir(hostile.x, hostile.y)}) cứ lảng vảng chặn đường tiếp tế. Hạ ${count} ${monster === 'zombie' ? 'xác sống' : 'con quái'} ở đó giúp chúng tôi.`,
      });
    }
    const lair = near(atlas.lairs.filter((l) => !l.story))[0];
    if (lair) {
      drafts.push({
        kind: 'clear_lair', target: lair.id, count: 1, d: Math.max(1, Math.min(5, lair.danger)),
        title: `Phá ${lair.name}`,
        text: `${lair.name} (${dir(lair.x, lair.y)}) là nơi bầy quái kéo về mỗi đêm. Vào trong, phá thứ chúng canh giữ và dọn sạch ổ.`,
      });
    }
    const asks = BRING_BY_REGION[loc.region] ?? BRING_BY_REGION.wild;
    const ask = asks[Math.floor(rng() * asks.length)]!;
    drafts.push({
      kind: 'bring', item: ask.item, count: ask.count, d: 1,
      title: `Tiếp tế cho ${loc.name}`,
      text: `Vùng này thiếu ${itemLabel(ask.item, ask.count)}. Mang tới đây cho tôi, tôi trả công xứng đáng.`,
    });
    const hidden = near(atlas.locations.filter((l) => l.hidden && l.id !== loc.id && !NO_VISIT.has(l.kind)))[0];
    if (hidden) {
      drafts.push({
        kind: 'visit', target: hidden.id, count: 1, d: Math.max(1, Math.min(5, hidden.danger)), boatOk: true,
        title: `Thám thính ${hidden.name}`,
        text: `Người của tôi thấy có ${hidden.name} ở ${dir(hidden.x, hidden.y)}. Tới đó xem tình hình rồi về kể lại.`,
      });
    }
    const bridge = near(atlas.bridges.filter((b) => b.broken))[0];
    if (bridge) {
      drafts.push({
        kind: 'repair_bridge', target: bridge.id, count: 1, d: 2, boatOk: true,
        title: `Sửa ${bridge.name}`,
        text: `${bridge.name} (${dir(bridge.x, bridge.y)}) bị phá từ hồi sơ tán. Sửa lại nó (gỗ, đá, quặng sắt) để người ta qua lại được.`,
      });
    }
    const note = near(notes.filter((x) => x.lore !== LORE_STORY_START && x.lore !== LORE_STORY_END && x.loc !== loc.id && !NO_VISIT.has(atlas.locationById.get(x.loc ?? '')?.kind ?? '')))[0];
    if (note) {
      const where = locName(note.loc);
      drafts.push({
        kind: 'read_note', target: note.id, count: 1, d: 1,
        title: 'Mảnh giấy bỏ quên',
        text: `Có người để lại ghi chép ở ${where ?? 'một nơi'} (${dir(note.x, note.y)}). Đọc xem họ viết gì, có khi biết thêm về chuyện đã xảy ra.`,
      });
    }

    // Shuffle (Fisher–Yates with the settlement's rng) and take 3..5.
    for (let i = drafts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [drafts[i], drafts[j]] = [drafts[j]!, drafts[i]!];
    }
    const want = QUESTS_MIN + Math.floor(rng() * (QUESTS_MAX - QUESTS_MIN + 1));
    const picked = drafts.slice(0, want);
    let prev: string | undefined;
    picked.forEach((dr, i) => {
      const m = KIND_MULT[dr.kind];
      const k = m * xpLevelMult(questLevel(dr.d)); // level bands (worldLevel.ts)
      const reward: QuestDef['reward'] = { xp: Math.round((50 + 45 * dr.d) * k), coins: Math.round((10 + 12 * dr.d) * k) };
      if (dr.kind === 'kill') reward.items = { bandage: 2 };
      if (dr.kind === 'clear_lair' && dr.d >= 3) reward.items = { medicine: 1 };
      if (dr.kind === 'visit' && rng() < 0.3) reward.items = { old_map: 1 };
      if ((dr.kind === 'clear_lair' || dr.kind === 'repair_bridge') && tier2.length && rng() < 0.5) reward.blueprints = [tier2[Math.floor(rng() * tier2.length)]!];
      if ((dr.kind === 'kill' || dr.kind === 'read_note') && rng() < 0.3) {
        const other = near(atlas.locations.filter((l) => l.hidden && l.id !== loc.id && l.id !== dr.target && !NO_VISIT.has(l.kind)))[1];
        if (other) reward.reveal = [other.id];
      }
      // Smithing plans of tier 3–4 (smithing.ts PLAN_SOURCES): about a third of the quests without another item or blueprint.
      if (!reward.items && !reward.blueprints && rng() < QUEST_PLAN_CHANCE) {
        reward.items = { [planItem(EQ_FAMILIES[Math.floor(rng() * EQ_FAMILIES.length)]!, dr.d >= 2 ? 4 : 3)]: 1 };
      }
      const q: QuestDef = {
        id: nextId(),
        giver: giver.id,
        title: dr.title,
        text: dr.text,
        kind: dr.kind,
        ...(dr.target ? { target: dr.target } : {}),
        ...(dr.monster ? { monster: dr.monster } : {}),
        ...(dr.item ? { item: dr.item } : {}),
        count: dr.count,
        reward,
        ...(i >= 2 && prev ? { after: prev } : {}),
      };
      if (dr.boatOk) {
        if (!boatAssigned.done && loc.region === 'riverlands' && (dr.kind === 'repair_bridge' || !picked.some((o) => o.kind === 'repair_bridge'))) {
          q.reward.blueprints = ['boat'];
          boatAssigned.done = true;
        } else boatFallback.push(q);
      }
      out.push(q);
      prev = q.id;
    });
  }
  if (!boatAssigned.done) {
    const q = boatFallback.find((x) => x.kind === 'repair_bridge') ?? boatFallback[0];
    if (q) q.reward.blueprints = ['boat'];
  }
  out.push(...personalQuests(atlas, seed, mapW, mapH), ...raceQuests(atlas, seed, mapW, mapH));
  return out;
}

/** Saved world extra. */
interface QuestsSave {
  v: 1;
  defs: QuestDef[];
}

export class QuestSystem {
  defs: QuestDef[] = [];
  private byId = new Map<string, QuestDef>();
  /** By everybody a quest has to do with: giver, both sides, receiver. */
  private byGiver = new Map<string, QuestDef[]>();
  private nextOf = new Set<string>();
  /** NPCs each player talked to this run (their offers appear in S2C quests). */
  private readonly talked = new Map<string, Set<string>>();
  /** Quests already announced as ready (once per run). */
  private readonly readyTold = new Map<string, Set<string>>();
  private acc = 0;

  constructor(private readonly game: Game) {}

  private index(): void {
    this.byId = new Map(this.defs.map((q) => [q.id, q]));
    this.byGiver = new Map();
    this.nextOf = new Set();
    for (const q of this.defs) {
      for (const id of new Set([...offeredBy(q), ...turnInAt(q)])) {
        const l = this.byGiver.get(id);
        if (l) l.push(q);
        else this.byGiver.set(id, [q]);
      }
      if (q.after) this.nextOf.add(q.after);
    }
  }

  /** Saved defs (valid ones) or freshly generated ones (new world, or a world saved before quests). */
  load(raw: unknown): void {
    const a = atlasOf(this.game);
    const d = raw as Partial<QuestsSave> | undefined;
    if (d && d.v === 1 && Array.isArray(d.defs) && d.defs.length) {
      const npcs = new Set(a?.npcs.map((x) => x.id) ?? []);
      this.defs = d.defs.filter((q) => q && typeof q.id === 'string' && typeof q.giver === 'string' && (!a || [...offeredBy(q), ...turnInAt(q)].every((id) => npcs.has(id))));
      // A world saved before the personal requests or the civilizations' quests gets the missing ones.
      const have = new Set(this.defs.map((q) => q.id));
      const { seed, w, h } = this.game.world;
      if (a) this.defs.push(...[...personalQuests(a, seed, w, h), ...raceQuests(a, seed, w, h)].filter((q) => !have.has(q.id)));
    } else {
      this.defs = a ? generateQuests(a, this.game.world.seed, this.game.world.w, this.game.world.h) : [];
      if (a) log(`Quests generated: ${this.defs.length} (${this.defs.filter((q) => q.story).length} story)`);
    }
    this.index();
  }

  toSave(): QuestsSave {
    return { v: 1, defs: this.defs };
  }

  def(id: string): QuestDef | undefined {
    return this.byId.get(id);
  }

  private npc(id: string): NpcSite | undefined {
    return atlasOf(this.game)?.npcs.find((n) => n.id === id);
  }

  // ---------------------------------------------------------------- State

  private lairEligible(p: Player, lairId: string): boolean {
    const lairs = lairsOf(this.game);
    const v = lairs?.view?.(lairId, p) ?? lairs?.viewsFor(p).find((l) => l.id === lairId);
    return !!v && (!!v.claimable || !!v.claimed);
  }

  progress(p: Player, q: QuestDef): number {
    const st = p.quests.get(q.id);
    if (!st) return 0;
    switch (q.kind) {
      case 'bring':
        return Math.min(q.count, countItem(p.inv, q.item ?? 'wood'));
      case 'deliver':
        return q.count;
      case 'clear_lair':
        // A storyline must not end because somebody else was faster.
        if (q.saga && q.target && lairsOf(this.game)?.isCleared?.(q.target)) return q.count;
        return q.target && this.lairEligible(p, q.target) ? q.count : Math.min(q.count, st.progress);
      case 'repair_bridge':
        return q.target && this.game.bridges.isRepaired(q.target) ? q.count : Math.min(q.count, st.progress);
      default:
        return Math.min(q.count, st.progress);
    }
  }

  /** Offer not available (yet, or any more) to p. */
  private locked(p: Player, q: QuestDef): boolean {
    if (q.after && !p.questsDone.has(q.after)) return true;
    if (q.minRel && this.game.social.level(p, q.giver) < q.minRel) return true; // a personal request (social.ts)
    if (q.minLv && p.level < q.minLv) return true;
    if (q.faction && q.tier && this.game.factions.rank(p, q.faction).questTier < q.tier) return true;
    if (q.kind === 'clear_lair' && !q.saga && q.target && lairsOf(this.game)?.isCleared?.(q.target) && !this.lairEligible(p, q.target)) return true;
    if (q.kind === 'repair_bridge' && q.target && this.game.bridges.isRepaired(q.target)) return true;
    return false;
  }

  status(p: Player, q: QuestDef): QuestView['status'] | 'locked' {
    if (p.quests.has(q.id)) return this.progress(p, q) >= q.count ? 'ready' : 'active';
    if (p.questsDone.has(q.id) && !(q.again && q.faction && this.game.factions.rep(p, q.faction) < 0)) return 'done';
    return this.locked(p, q) ? 'locked' : 'offer';
  }

  view(p: Player, q: QuestDef, status: QuestView['status']): QuestView {
    const a = atlasOf(this.game);
    const v: QuestView = { ...q, status, progress: status === 'done' ? q.count : this.progress(p, q), giverName: this.npc(q.giver)?.name ?? '?' };
    if (!a) return v;
    if (q.to || q.sides) {
      const at = turnInAt(q).flatMap((id) => this.npc(id) ?? []);
      v.turnIn = at.map((n) => ({ npc: n.id, name: `${n.name} (${a.locationById.get(n.loc)?.name ?? '?'})` }));
      if (q.to && at[0] && (status === 'ready' || !q.target)) {
        v.tx = Math.floor(at[0].x);
        v.ty = Math.floor(at[0].y);
        return v;
      }
    }
    if (!q.target) return v;
    const ex = this.game.explore;
    const put = (name: string | undefined, x?: number, y?: number) => {
      if (name) v.targetName = name;
      if (x !== undefined && y !== undefined) {
        v.tx = x;
        v.ty = y;
      }
    };
    switch (q.kind) {
      case 'kill':
      case 'repair':
      case 'visit': {
        const l = a.locationById.get(q.target);
        if (l) ex.knows(p, l.id) ? put(l.name, l.x, l.y) : put(q.kind === 'visit' ? '???' : l.name);
        break;
      }
      case 'clear_lair': {
        const l = a.lairs.find((x) => x.id === q.target);
        if (l) ex.knowsLair(p, l.id) ? put(l.name, l.x, l.y) : put(l.name);
        break;
      }
      case 'repair_bridge': {
        const b = a.bridges.find((x) => x.id === q.target);
        if (b) put(b.name, b.x, b.y);
        break;
      }
      case 'read_note': {
        const n = a.notes.find((x) => x.id === q.target);
        if (n) {
          const known = !n.loc || ex.knows(p, n.loc);
          const at = outdoorSpot(a, n);
          const place = a.locationById.get(n.loc ?? '')?.name;
          const house = known && n.site ? a.siteById.get(n.site)?.name : undefined;
          put(house ? (place && !house.includes(place) ? `${house}, ${place}` : house) : place ?? 'Ghi chép', known ? at.x : undefined, known ? at.y : undefined);
        }
        break;
      }
    }
    return v;
  }

  /** Accepted side quests of p as their views (soul_guide blessing). */
  activeViews(p: Player): QuestView[] {
    return [...p.quests.keys()].flatMap((id) => {
      const q = this.byId.get(id);
      return q ? [this.view(p, q, this.status(p, q) === 'ready' ? 'ready' : 'active')] : [];
    });
  }

  /** Quests of an NPC for p (offers, active, ready; done ones are left out). */
  forNpc(p: Player, npcId: string): QuestView[] {
    const out: QuestView[] = [];
    for (const q of this.byGiver.get(npcId) ?? []) {
      const st = this.status(p, q);
      if (st === 'locked' || st === 'done' || (st === 'offer' && !offeredBy(q).includes(npcId))) continue;
      // Done but taken elsewhere: here it is only under way.
      out.push(this.view(p, q, st === 'ready' && !turnInAt(q).includes(npcId) ? 'active' : st));
    }
    return out;
  }

  markFor(p: Player, npcId: string): 'offer' | 'turnin' | undefined {
    let offer = false;
    for (const q of this.byGiver.get(npcId) ?? []) {
      const st = this.status(p, q);
      if (st === 'ready' && turnInAt(q).includes(npcId)) return 'turnin';
      if (st === 'offer' && offeredBy(q).includes(npcId)) offer = true;
    }
    return offer ? 'offer' : undefined;
  }

  /** S2C quests: active, ready, done, and the offers of NPCs p talked to this run. */
  listFor(p: Player): QuestView[] {
    const talked = this.talked.get(p.key);
    const out: QuestView[] = [];
    for (const q of this.defs) {
      const st = this.status(p, q);
      if (st === 'locked' || (st === 'offer' && !offeredBy(q).some((id) => talked?.has(id)))) continue;
      out.push(this.view(p, q, st));
    }
    return out;
  }

  sendList(s: Session, p: Player): void {
    this.game.send(s, { t: 'quests', list: this.listFor(p) });
  }

  /** SelfState.quests. */
  summary(p: Player): { id: string; progress: number; ready: boolean; free?: boolean }[] {
    const out: { id: string; progress: number; ready: boolean; free?: boolean }[] = [];
    for (const id of p.quests.keys()) {
      const q = this.byId.get(id);
      if (!q) continue;
      const progress = this.progress(p, q);
      out.push({ id, progress, ready: progress >= q.count, ...(uncounted(q) ? { free: true } : {}) });
    }
    return out;
  }

  noteTalk(p: Player, npcId: string): void {
    let t = this.talked.get(p.key);
    if (!t) this.talked.set(p.key, (t = new Set()));
    t.add(npcId);
  }

  activeSideCount(p: Player): number {
    let n = 0;
    for (const id of p.quests.keys()) if (!uncounted(this.byId.get(id))) n++;
    return n;
  }

  // ---------------------------------------------------------------- Messages

  /** The nearest of the NPCs `ids` in talking range; null (and p is told why) when there is none or they cannot talk now. */
  private atOneOf(s: Session, p: Player, ids: string[]): string | null {
    const all = ids.flatMap((id) => this.npc(id) ?? []);
    const n = all.map((o) => ({ o, d: this.game.npcs.dist(p, o) })).sort((a, b) => a.d - b.d)[0];
    if (!n || n.d > NPC_TALK_RANGE + NPC_RANGE_SLACK) {
      this.game.toast(s, `Hãy tới gặp ${all.map((o) => o.name).join(' hoặc ') || 'người giao việc'}`, 'error');
      return null;
    }
    const why = this.game.npcs.ai.block(n.o.id, false);
    if (why) {
      this.game.toast(s, why, 'error');
      return null;
    }
    this.game.npcs.ai.hold(n.o.id, p);
    return n.o.id;
  }

  private changed(s: Session, p: Player, npc: string, gain?: number): void {
    this.sendList(s, p);
    this.game.npcs.refresh(s, p, npc, gain);
    this.game.social.flush(p);
  }

  handleAccept(s: Session, p: Player, m: Record<string, unknown>): void {
    const q = typeof m.id === 'string' ? this.byId.get(m.id) : undefined;
    if (!q || p.dead) return;
    if (this.status(p, q) !== 'offer') {
      this.game.toast(s, 'Nhiệm vụ này không nhận được', 'error');
      return;
    }
    const at = this.atOneOf(s, p, offeredBy(q));
    if (!at) return;
    if (!uncounted(q) && this.activeSideCount(p) >= QUEST_MAX_ACTIVE) {
      this.game.toast(s, `Đang làm tối đa ${QUEST_MAX_ACTIVE} nhiệm vụ: xong hoặc bỏ bớt một cái`, 'error');
      return;
    }
    p.quests.set(q.id, { progress: 0 });
    this.revealFor(p, q);
    log(`${p.name} accepted quest ${q.id} "${q.title}"`);
    this.game.toast(s, `📜 Nhận nhiệm vụ: ${q.title}`);
    this.changed(s, p, at);
  }

  /** On accept: the place the quest sends p to becomes known (visit target, the lair's location, the note's location). */
  private revealFor(p: Player, q: QuestDef): void {
    const a = atlasOf(this.game);
    if (!a) return;
    const by = this.npc(q.giver)?.name;
    const home = q.to && this.npc(q.to)?.loc;
    if (home) this.game.explore.reveal(p, home, by);
    if (!q.target) return;
    let loc: string | null | undefined;
    if (q.kind === 'visit' || q.kind === 'kill' || q.kind === 'repair') loc = q.target;
    else if (q.kind === 'clear_lair') {
      const l = a.lairs.find((x) => x.id === q.target);
      loc = l?.loc;
      if (l?.hidden && l.loc && !p.known.has(l.id)) p.known.add(l.id); // the hidden entrance too
    } else if (q.kind === 'read_note') loc = a.notes.find((x) => x.id === q.target)?.loc;
    if (loc) this.game.explore.reveal(p, loc, by);
  }

  handleAbandon(s: Session, p: Player, m: Record<string, unknown>): void {
    const q = typeof m.id === 'string' ? this.byId.get(m.id) : undefined;
    if (!q || !p.quests.has(q.id)) return;
    p.quests.delete(q.id);
    this.readyTold.get(p.key)?.delete(q.id);
    this.game.gods.taboo(p, 'break_quest');
    this.game.toast(s, `Đã bỏ nhiệm vụ: ${q.title}`);
    this.changed(s, p, q.giver);
  }

  handleTurnIn(s: Session, p: Player, m: Record<string, unknown>): void {
    const q = typeof m.id === 'string' ? this.byId.get(m.id) : undefined;
    if (!q || p.dead || !p.quests.has(q.id)) return;
    if (this.status(p, q) !== 'ready') {
      this.game.toast(s, 'Nhiệm vụ chưa xong', 'error');
      return;
    }
    const at = this.atOneOf(s, p, turnInAt(q));
    if (!at) return;
    const again = p.questsDone.has(q.id);
    if (q.kind === 'bring' && q.item) removeItem(p.inv, q.item, q.count);
    p.quests.delete(q.id);
    p.questsDone.add(q.id);
    this.readyTold.get(p.key)?.delete(q.id);
    this.pay(s, p, q, at, again);
    log(`${p.name} turned in quest ${q.id} "${q.title}"`);
    this.changed(s, p, at, this.game.social.onQuest(p, at));
  }

  /** Reputation (and tension) for quest `q` turned in to NPC `at`; what was paid, for the toast. */
  private payRep(p: Player, q: QuestDef, at: string): string[] {
    const own = q.sides?.find((o) => o.npc === at)?.rep ?? q.rep;
    const n = this.npc(at);
    const f = this.game.factions;
    const side = q.faction ?? (q.story || !n ? null : f.ofNpc(n));
    const rep: Partial<Record<FactionId, number | undefined>> = own ?? (side ? { [side]: q.faction ? undefined : SIDE_QUEST_REP } : {});
    const list = Object.entries(rep) as [FactionId, number | undefined][];
    const out: string[] = [];
    for (const [id, v] of list) {
      // Quests that name several peoples say exactly what each takes: nothing more spills over.
      const got = Math.round(f.repAdd(p, id, v, q.saga ? 'story' : 'quest', list.length > 1 ? { raw: true } : {}));
      if (got) out.push(`${got > 0 ? '+' : '−'}${Math.abs(got)} danh tiếng ${FACTIONS[id].icon} ${FACTIONS[id].name}`);
    }
    if (q.tension) (this.game as { diplomacy?: { move(pair: string, by: number, why: string): void } }).diplomacy?.move(q.tension.pair, q.tension.by, q.title);
    return out;
  }

  private pay(s: Session, p: Player, q: QuestDef, at: string, again = false): void {
    if (again) {
      this.game.toast(s, `🎯 Hoàn thành: ${q.title} (${this.payRep(p, q, at).join(', ')})`);
      return;
    }
    const r = q.reward;
    const final = !!q.story && !this.nextOf.has(q.id);
    const parts = [`+${r.xp} XP`];
    let lost = false;
    if (r.coins > 0) {
      const left = addItem(p.inv, 'coin', r.coins);
      if (left > 0) lost = true;
      parts.push(`+${r.coins - left} 🟡`);
    }
    for (const [item, qty] of Object.entries(r.items ?? {}) as [ItemId, number][]) {
      const left = addItem(p.inv, item, qty);
      if (left > 0) lost = true;
      if (left < qty) parts.push(`+${itemLabel(item, qty - left)}`);
    }
    for (const id of r.blueprints ?? []) if (learnBlueprint(p, id)) parts.push(`📘 ${BLUEPRINTS[id].name}`);
    if (final) {
      p.essence += STORY_FINAL_ESSENCE;
      parts.push(`+${STORY_FINAL_ESSENCE} ✨`);
    }
    parts.push(...this.payRep(p, q, at));
    this.game.toast(s, `🎯 Hoàn thành: ${q.title} (${parts.join(', ')})`);
    if (lost) this.game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
    for (const loc of r.reveal ?? []) this.game.explore.reveal(p, loc, this.npc(q.giver)?.name);
    giveXp(this.game, p, r.xp);
    if (final) this.game.systemChat(`📡 ${p.display} đã biết được sự thật về Dự án Bình Minh!`);
    if (q.saga && q.faction && !this.nextOf.has(q.id)) this.game.systemChat(`✨ ${p.display} ${SAGAS[q.faction]?.end}!`);
  }

  // ---------------------------------------------------------------- Hooks

  /** A kill credited to p (combat.ts). */
  onKill(p: Player, kind: MonsterKind, x: number, y: number): void {
    if (!p.quests.size) return;
    const a = atlasOf(this.game);
    for (const [id, st] of p.quests) {
      const q = this.byId.get(id);
      if (!q || q.kind !== 'kill' || st.progress >= q.count) continue;
      if (q.kinds ? !q.kinds.includes(kind) : q.monster && q.monster !== kind) continue;
      if (q.zone && q.zone !== 'start' && q.monster === ZONE_BOSS_KIND[q.zone]) continue; // the zone boss counts through onZoneBoss (every contributor)
      if (q.zone && !q.target && zoneAt(x, y, this.game.world.w, this.game.world.h) !== q.zone) continue;
      if (q.target) {
        const l = a?.locationById.get(q.target);
        if (!l || Math.hypot(x - l.x, y - l.y) > l.r + KILL_NEAR) continue;
      }
      st.progress++;
    }
  }

  /** A zone boss died and `p` helped (zoneBosses.ts): their "beat the boss" quest of that zone is done. */
  onZoneBoss(p: Player, zone: ZoneId): void {
    for (const [id, st] of p.quests) {
      const q = this.byId.get(id);
      if (q && q.kind === 'kill' && zone !== 'start' && q.monster === ZONE_BOSS_KIND[zone] && q.zone === zone && st.progress < q.count) st.progress = q.count;
    }
  }

  /** A lair was cleared (lairs.ts): its eligible players' clear_lair quests are done. */
  onLairCleared(lairId: string, eligibleKeys: string[]): void {
    const lair = atlasOf(this.game)?.lairs.find((l) => l.id === lairId);
    for (const key of eligibleKeys) {
      const p = this.game.players.get(key);
      if (!p) continue;
      if (lair) this.game.factions.repAdd(p, this.game.factions.at(lair.x, lair.y, lair.loc), undefined, 'lair');
      for (const [id, st] of p.quests) {
        const q = this.byId.get(id);
        if (q?.kind === 'clear_lair' && q.target === lairId) st.progress = q.count;
      }
    }
  }

  /** p read note `noteId` (notes.ts). */
  onNoteRead(p: Player, noteId: string): void {
    for (const [id, st] of p.quests) {
      const q = this.byId.get(id);
      if (q?.kind === 'read_note' && q.target === noteId) st.progress = q.count;
    }
  }

  /** p repaired bridge `id` (bridges.ts). Others' quests count through bridges.isRepaired. */
  onBridgeRepaired(p: Player, bridgeId: string): void {
    for (const [id, st] of p.quests) {
      const q = this.byId.get(id);
      if (q?.kind === 'repair_bridge' && q.target === bridgeId) st.progress = q.count;
    }
  }

  /** Visit check for one player. */
  checkVisits(p: Player): void {
    const a = atlasOf(this.game);
    if (!a) return;
    const room = p.dungeon && parseRoom(p.dungeon.id);
    const site = room?.kind === 'site' ? a.siteById.get(room.building) : undefined;
    if (p.dungeon && !site) return;
    for (const [id, st] of p.quests) {
      const q = this.byId.get(id);
      if (!q || (q.kind !== 'visit' && q.kind !== 'repair') || !q.target || st.progress >= q.count) continue;
      const l = a.locationById.get(q.target);
      if (!l || !(site ? site.loc === l.id : visited(l, p.x, p.y))) continue;
      if (q.kind === 'repair' && q.item) {
        if (countItem(p.inv, q.item) < q.count) continue;
        removeItem(p.inv, q.item, q.count);
        const s = this.game.sessionOf(p.key);
        if (s) this.game.toast(s, `🔨 Đã dùng ${itemLabel(q.item, q.count)} sửa ${l.name}`);
      }
      st.progress = q.count;
    }
  }

  tick(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || !p.quests.size) continue;
      this.checkVisits(p);
      let told = this.readyTold.get(p.key);
      let any = false;
      for (const id of p.quests.keys()) {
        const q = this.byId.get(id);
        if (!q || told?.has(id) || this.progress(p, q) < q.count) continue;
        if (!told) this.readyTold.set(p.key, (told = new Set()));
        told.add(id);
        any = true;
        const who = turnInAt(q).flatMap((id) => this.npc(id)?.name ?? []).join(' hoặc ') || 'người giao việc';
        if (q.kind !== 'deliver') this.game.toast(s, `✔ ${q.title}: ${q.to ? 'tới' : 'về'} gặp ${who} để nhận thưởng`);
      }
      if (any) this.sendList(s, p);
    }
  }
}

/** Who offers `q`, and who takes it back (a conflict quest: both sides for both). */
export const offeredBy = (q: QuestDef): string[] => q.sides?.map((o) => o.npc) ?? [q.giver];
export const turnInAt = (q: QuestDef): string[] => q.sides?.map((o) => o.npc) ?? [q.to ?? q.giver];
/** Does not take one of the QUEST_MAX_ACTIVE places. */
const uncounted = (q: QuestDef | undefined): boolean => !!q && (!!q.story || !!q.free);

/** p outdoors at (x, y) counts as visiting `l`: within r + VISIT_MARGIN. A lab only counts from the inside (checkVisits). */
export function visited(l: MapLocation, x: number, y: number): boolean {
  if (l.kind === 'lab') return false;
  return Math.hypot(x - l.x, y - l.y) <= l.r + VISIT_MARGIN;
}

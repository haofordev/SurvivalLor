/*
 * Factions and reputation (2026-12-23). Contract.
 *
 * Each civilization is a faction owning zones, cities and NPCs (MapLocation.faction; NpcState.faction only when it differs). Reputation is
 * per player and faction, REP_MIN..REP_MAX, saved in PlayerSave.rep (missing = the starting value for the player's race), lost with the
 * character on permadeath like relationships. Only server repAdd(p, faction, n, why) changes it: capped per source and world day
 * (REP_SOURCES), and a share REP_SPILL goes to allies (+) and rivals (−).
 *
 * What a rank does (REP_RANKS): price multiplier at that faction's NPCs, city entry, guard behaviour, quest tier, blueprints and exclusive
 * goods. Guards never kill on sight unless the rank is 'hostile': below 'neutral' they warn (GUARD_WARN_SEC), then escort the player to
 * the gate. City access is an NPC rule, not a terrain rule, so losing rank inside never traps anyone. A story or bribe quest of every
 * faction can always be taken from its envoy outside the walls, so nobody is locked out for good.
 *
 * Outlaws are groups of the same races that answer to no court: they are always hostile and use monster kinds. Killing them raises
 * reputation with the faction they broke from. Killing peaceful NPCs is impossible (players cannot hit them).
 *
 * Faction conflicts move with the world: FactionWar (server factions.ts) keeps a tension 0..100 per rival pair; caravans, patrol fights
 * and quests move it; at 100 a border skirmish event starts, at 0 a truce. Tension is saved with the world.
 */
import type { MonsterKind } from './types';
import type { RaceId } from './races';
import type { ZoneId } from './zones';

export type FactionId =
  | 'kingdom' | 'canopy' | 'ironroot' | 'stoneforge' | 'marsh' | 'crimson' | 'serpent' | 'dragonspine' | 'forsaken' | 'abyssal' | 'atlantis' | 'divine';
export type Relation = 'ally' | 'neutral' | 'rival';

export interface FactionDef {
  id: FactionId;
  name: string;
  icon: string;
  color: string;
  race: RaceId;
  /** Zones it holds; the first one holds the capital. */
  zones: ZoneId[];
  capital: string;
  ruler: string;
  ally: FactionId[];
  rival: FactionId[];
  /** Reputation of a new character; own race +150, races of rivals −50 (startRep). */
  start: number;
  desc: string;
}
export const FACTIONS: Record<FactionId, FactionDef> = {
  kingdom: { id: 'kingdom', name: 'Vương Quốc Loài Người', icon: '🏰', color: '#c9a24a', race: 'human', zones: ['start'], capital: 'Vọng Thành', ruler: 'Nữ vương Elinor', ally: ['stoneforge', 'canopy'], rival: ['crimson', 'abyssal'], start: 100, desc: 'Đồng cỏ, thị trấn và thành phố đang được dựng lại.' },
  canopy: { id: 'canopy', name: 'Hội Đồng Tán Cây', icon: '🌳', color: '#5fa84f', race: 'elf', zones: ['canopy', 'greenwood'], capital: 'Lunaril', ruler: 'Trưởng lão Sylvane', ally: ['kingdom', 'marsh'], rival: ['ironroot', 'dragonspine'], start: 0, desc: 'Thành phố trên những thân cây khổng lồ.' },
  ironroot: { id: 'ironroot', name: 'Liên Minh Rễ Sắt', icon: '🍄', color: '#a07a3a', race: 'goblin', zones: ['ironroot'], capital: 'Chợ Rễ Sắt', ruler: 'Bà trùm Zikka', ally: ['abyssal', 'marsh'], rival: ['canopy', 'stoneforge'], start: 0, desc: 'Các bang yêu tinh dưới rễ cây, buôn mọi thứ.' },
  stoneforge: { id: 'stoneforge', name: 'Vương Quốc Lò Đá', icon: '⚒️', color: '#b08a5a', race: 'dwarf', zones: ['stonehalls', 'stonefall'], capital: 'Khazgrim', ruler: 'Vua Borin Tay Thép', ally: ['kingdom', 'dragonspine'], rival: ['ironroot', 'abyssal'], start: 0, desc: 'Thành phố trong lòng núi và những lò rèn cổ.' },
  marsh: { id: 'marsh', name: 'Cộng Đồng Pha Lê', icon: '💎', color: '#5fc0d0', race: 'slime', zones: ['grotto', 'swamp'], capital: 'Hồ Ngân', ruler: 'Mẫu Thể Aquelle', ally: ['canopy', 'atlantis'], rival: ['forsaken'], start: 50, desc: 'Tộc Slime hiền hòa giữa đầm và động pha lê.' },
  crimson: { id: 'crimson', name: 'Lãnh Địa Huyết Sắc', icon: '🦇', color: '#a03048', race: 'vampire', zones: ['frozen'], capital: 'Lâu đài Valmora', ruler: 'Nữ bá tước Carmine', ally: ['forsaken', 'abyssal'], rival: ['kingdom', 'divine'], start: -50, desc: 'Lâu đài gothic trên cao nguyên tuyết.' },
  serpent: { id: 'serpent', name: 'Triều Đình Rắn', icon: '🐍', color: '#8a9a3a', race: 'lamia', zones: ['serpent', 'desert'], capital: 'Nagarath', ruler: 'Nữ tư tế Sethira', ally: ['atlantis'], rival: ['dragonspine', 'divine'], start: 0, desc: 'Đền cổ, vườn độc dược và mạch nước dưới sa mạc.' },
  dragonspine: { id: 'dragonspine', name: 'Long Tích Hội', icon: '🐉', color: '#c8643a', race: 'dragonkin', zones: ['dragonsky', 'volcano'], capital: 'Drakmar', ruler: 'Long chủ Vharok', ally: ['stoneforge'], rival: ['canopy', 'serpent'], start: 0, desc: 'Các gia tộc rồng trên đỉnh núi lửa.' },
  forsaken: { id: 'forsaken', name: 'Vương Quốc Lãng Quên', icon: '💀', color: '#7a80a0', race: 'undead', zones: ['crypts', 'shadow'], capital: 'Mortwyn', ruler: 'Vua Ossian', ally: ['crimson'], rival: ['marsh', 'divine'], start: -50, desc: 'Người chết tỉnh thức xây lại vương quốc của họ.' },
  abyssal: { id: 'abyssal', name: 'Triều Đình Vực Thẳm', icon: '😈', color: '#a0407a', race: 'demon', zones: ['abyss'], capital: 'Pandemora', ruler: 'Nữ hoàng Lilivane', ally: ['ironroot', 'crimson'], rival: ['kingdom', 'stoneforge'], start: -50, desc: 'Thành phố của khế ước, nhà hát và ấn chú.' },
  atlantis: { id: 'atlantis', name: 'Đế Chế Atlantis', icon: '🔱', color: '#3f80c0', race: 'atlantean', zones: ['atlantis', 'reef', 'coast'], capital: 'Atlantis', ruler: 'Nữ hoàng Thalassa', ally: ['marsh', 'serpent'], rival: ['abyssal'], start: 0, desc: 'Kinh thành dưới đáy biển và làng người cá.' },
  divine: { id: 'divine', name: 'Điện Chư Thần', icon: '✨', color: '#e8d48a', race: 'celestial', zones: ['divine', 'celestial'], capital: 'Elysar', ruler: 'Người Giữ Cân Aurel', ally: [], rival: ['forsaken', 'crimson'], start: 0, desc: 'Nơi phụng sự các vị thần; thần linh có danh tiếng riêng (gods.ts).' },
};
export const FACTION_ORDER = Object.keys(FACTIONS) as FactionId[];
export function factionOfZone(z: ZoneId): FactionId | null {
  return FACTION_ORDER.find((f) => FACTIONS[f].zones.includes(z)) ?? null;
}
export function relationOf(a: FactionId, b: FactionId): Relation {
  if (a === b || FACTIONS[a].ally.includes(b) || FACTIONS[b].ally.includes(a)) return 'ally';
  return FACTIONS[a].rival.includes(b) || FACTIONS[b].rival.includes(a) ? 'rival' : 'neutral';
}

/** Key of a pair of factions (order does not matter): tension, QuestDef.tension. */
export const pairKey = (a: FactionId, b: FactionId): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export const REP_MIN = -1000;
export const REP_MAX = 1000;
export type RepRankId = 'hostile' | 'wary' | 'neutral' | 'friendly' | 'honoured' | 'exalted';
export interface RepRank { id: RepRankId; at: number; name: string; icon: string; price: number; enter: boolean; guards: 'attack' | 'escort' | 'ignore' | 'help'; questTier: 0 | 1 | 2 | 3 }
/** From low to high; `at` is the lowest value of the rank. */
export const REP_RANKS: RepRank[] = [
  { id: 'hostile', at: REP_MIN, name: 'Thù địch', icon: '⚔️', price: 2, enter: false, guards: 'attack', questTier: 0 },
  { id: 'wary', at: -400, name: 'Dè chừng', icon: '👁️', price: 1.25, enter: false, guards: 'escort', questTier: 0 },
  { id: 'neutral', at: -100, name: 'Trung lập', icon: '⚪', price: 1, enter: true, guards: 'ignore', questTier: 1 },
  { id: 'friendly', at: 200, name: 'Thân thiện', icon: '🟢', price: 0.95, enter: true, guards: 'help', questTier: 2 },
  { id: 'honoured', at: 500, name: 'Được kính trọng', icon: '🔵', price: 0.9, enter: true, guards: 'help', questTier: 3 },
  { id: 'exalted', at: 850, name: 'Người bạn của tộc', icon: '🟣', price: 0.85, enter: true, guards: 'help', questTier: 3 },
];
export function repRank(v: number): RepRank {
  let r = REP_RANKS[0]!;
  for (const q of REP_RANKS) if (v >= q.at) r = q;
  return r;
}
/** The faction a people belongs to. Fairies have no country of their own: they live among the elves. */
export const homeFaction = (race: RaceId): FactionId | undefined => FACTION_ORDER.find((f) => FACTIONS[f].race === (race === 'fairy' ? 'elf' : race));
export function startRep(f: FactionId, race: RaceId): number {
  const d = FACTIONS[f];
  const home = homeFaction(race);
  if (f === home) return d.start + 150;
  // Never below neutral at the start: every city can be visited by a newcomer.
  const hostile = !!home && d.rival.includes(home);
  return Math.max(-100, d.start - (hostile ? 50 : 0));
}
/** One price rule for client and server: relationship discount (0..0.15) and reputation; services never below 70%. */
export function finalPrice(base: number, relDiscount: number, rep: number, perk = 0): number {
  return Math.max(1, Math.ceil(base * Math.max(0.7, (1 - relDiscount) * repRank(rep).price * (1 - perk))));
}

export type RepSource = 'quest' | 'outlaw' | 'boss' | 'lair' | 'defence' | 'trade' | 'gift' | 'repair' | 'story' | 'tribute';
/** Points per event and most per world day from that source and faction (0 = no cap). */
export const REP_SOURCES: Record<RepSource, { each: number; day: number; why: string }> = {
  quest: { each: 25, day: 0, why: 'hoàn thành nhiệm vụ' },
  outlaw: { each: 1, day: 30, why: 'dẹp bọn phản loạn' },
  boss: { each: 40, day: 80, why: 'hạ chúa vùng' },
  lair: { each: 30, day: 60, why: 'dọn ổ quái' },
  defence: { each: 40, day: 80, why: 'bảo vệ khu dân cư' },
  trade: { each: 1, day: 10, why: 'buôn bán' },
  gift: { each: 2, day: 6, why: 'quà tặng' },
  repair: { each: 3, day: 15, why: 'sửa công trình' },
  story: { each: 80, day: 0, why: 'cốt truyện' },
  tribute: { each: 15, day: 45, why: 'cống phẩm cho sứ giả' },
};
/** S2C tension: one rival pair, 0 truce .. 100 border skirmish. */
export interface TensionView {
  a: FactionId;
  b: FactionId;
  v: number;
  state: 'truce' | 'calm' | 'tense' | 'skirmish';
  /** Seconds left of a truce or skirmish. */
  sec?: number;
  /** What moved it last, short Vietnamese text. */
  why?: string;
}
export const REP_SPILL = { ally: 0.25, rival: -0.2 } as const;
export const GUARD_WARN_SEC = 8;

export type OutlawId = 'redcap' | 'thornblood' | 'oathbreaker' | 'gelid' | 'bloodmad' | 'viper' | 'ashwing' | 'hollow' | 'pactless' | 'drowned' | 'fallen_choir' | 'bandits';
export interface OutlawDef { id: OutlawId; name: string; of: FactionId; /** Kinds it sends (monster kinds may be shared with wild fauna). */ kinds: MonsterKind[] }
export const OUTLAWS: Record<OutlawId, OutlawDef> = {
  bandits: { id: 'bandits', name: 'Băng cướp đường', of: 'kingdom', kinds: ['desert_bandit'] },
  thornblood: { id: 'thornblood', name: 'Gai Máu', of: 'canopy', kinds: ['elf_renegade'] },
  redcap: { id: 'redcap', name: 'Băng Mũ Đỏ', of: 'ironroot', kinds: ['forest_goblin', 'goblin_bomber'] },
  oathbreaker: { id: 'oathbreaker', name: 'Kẻ Phá Thề', of: 'stoneforge', kinds: ['dwarf_oathbreaker'] },
  gelid: { id: 'gelid', name: 'Bầy Nhớt Hoang', of: 'marsh', kinds: ['poison_slime', 'prism_slime'] },
  bloodmad: { id: 'bloodmad', name: 'Kẻ Khát Máu', of: 'crimson', kinds: ['blood_thrall', 'vampire_duelist'] },
  viper: { id: 'viper', name: 'Giáo phái Răng Độc', of: 'serpent', kinds: ['lamia_zealot', 'temple_cobra'] },
  ashwing: { id: 'ashwing', name: 'Cánh Tro', of: 'dragonspine', kinds: ['drake_rider'] },
  hollow: { id: 'hollow', name: 'Kẻ Rỗng', of: 'forsaken', kinds: ['undead_soldier', 'death_knight'] },
  pactless: { id: 'pactless', name: 'Kẻ Không Khế Ước', of: 'abyssal', kinds: ['imp', 'pit_fiend'] },
  drowned: { id: 'drowned', name: 'Đoàn Chìm', of: 'atlantis', kinds: ['drowned_sailor', 'deep_raider'] },
  fallen_choir: { id: 'fallen_choir', name: 'Dàn Ca Sa Ngã', of: 'divine', kinds: ['fallen_seraph', 'corrupted_acolyte'] },
};

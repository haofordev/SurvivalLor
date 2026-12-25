/*
 * Gods, patrons and blessings (2026-12-23). Contract.
 *
 * - Eight living gods in two courts (dawn / dusk) and three fallen gods (bosses of the fallen realm, never patrons).
 * - Shrines stand in cities of friendly factions and in the wild; temples (rooms) in Elysar and one per god's favoured zone. At a shrine
 *   or temple: C2S godPledge (from PLEDGE_LEVEL), godPray, godBless, godTrial. One patron at a time.
 * - Favour 0..FAVOUR_MAX per god, saved in PlayerSave.gods. It comes ONLY from deeds of the god's domain (GodDef.deeds; server gods.ts
 *   listens to existing events), at most FAVOUR_DAY a world day for the patron and a quarter of that for others. Praying gives nothing by
 *   itself: it shows the deeds and the next trial. Acts the god hates (GodDef.taboo) take favour away.
 * - Progress is by trials: at favour TRIAL_AT[i] the trial i + 1 opens; winning it raises the rank and unlocks that blessing. Blessings are
 *   abilities or rules that change how you play, not percent bonuses; one ACTIVE blessing at a time, changed at any shrine.
 * - Leaving a patron: favour with it falls to a third, ranks stay but its blessings sleep until you return. Pledging to a god of the other
 *   court also costs reputation of nobody: conflict between courts is played through quests (dawn and dusk each want the same relic).
 * - Fallen realm: Terrain.Corrupt tiles build corruption 0..100 on the player (CORRUPT_PER_SEC, ward_grace stops it, cleansing altars
 *   remove it); at 100 a fallen shade of the player attacks. Three seals (one per fallen god) can be restored by the whole server; each
 *   restored seal turns part of the corrupted ground back for good (world state).
 */
import type { ItemId } from './types';
import type { ZoneId } from './zones';

export type GodId = 'solara' | 'thalor' | 'sylvara' | 'durgrim' | 'nyxara' | 'vaelor' | 'morrigan' | 'ssethis';
export type FallenGodId = 'morvath' | 'ishkara' | 'belthas';
export type GodCourt = 'dawn' | 'dusk';
export type GodDeed =
  | 'kill_undead' | 'kill_demon' | 'kill_sea' | 'kill_boss' | 'kill_night' | 'kill_elite' | 'heal_other' | 'defend' | 'harvest' | 'plant' | 'mine' | 'forge' | 'repair'
  | 'fish' | 'discover' | 'dive' | 'travel' | 'brew' | 'cure' | 'survive_night' | 'chest' | 'revive_npc';
export type GodTaboo = 'kill_neutral' | 'leave_npc_down' | 'break_quest' | 'die_boss' | 'none';

export interface BlessingDef { id: string; name: string; icon: string; desc: string; /** Seconds between uses (0 = always on while active). */ cooldown: number }
export interface GodDef {
  id: GodId;
  name: string;
  title: string;
  icon: string;
  color: string;
  court: GodCourt;
  domain: string;
  /** Favour per event. */
  deeds: Partial<Record<GodDeed, number>>;
  taboo: GodTaboo;
  /** Zone with its temple besides Elysar. */
  zone: ZoneId;
  rival: GodId;
  /** One per trial, in order. */
  blessings: [BlessingDef, BlessingDef, BlessingDef];
  lore: string;
}
const b = (id: string, name: string, icon: string, cooldown: number, desc: string): BlessingDef => ({ id, name, icon, cooldown, desc });
export const GODS: Record<GodId, GodDef> = {
  solara: { id: 'solara', name: 'Solara', title: 'Nữ thần Bình Minh', icon: '☀️', color: '#f0c040', court: 'dawn', domain: 'Ánh sáng, che chở', deeds: { kill_undead: 2, survive_night: 25, defend: 30, heal_other: 3 }, taboo: 'leave_npc_down', zone: 'start', rival: 'nyxara', lore: 'Người thắp ngọn đèn đầu tiên.', blessings: [
    b('sun_lantern', 'Đèn Mặt Trời', '🏮', 0, 'Mình tỏa sáng 6 ô, xua cả vùng tối; quái bóng tối không ẩn thân được trong vùng sáng.'),
    b('dawn_ward', 'Vòng Bình Minh', '🔆', 180, 'Dựng một vòng sáng 5 giây: quái thường không bước vào được.'),
    b('second_dawn', 'Bình Minh Thứ Hai', '🌅', 3600, 'Một đòn đáng lẽ giết mình thì còn 1 máu và quái quanh mình bị đẩy lùi.')] },
  thalor: { id: 'thalor', name: 'Thalor', title: 'Thần Thủy Triều', icon: '🌊', color: '#3f90d0', court: 'dawn', domain: 'Biển, dòng chảy', deeds: { fish: 4, dive: 10, kill_sea: 2, discover: 8 }, taboo: 'none', zone: 'atlantis', rival: 'ssethis', lore: 'Người kéo Atlantis xuống để cứu nó khỏi lửa.', blessings: [
    b('tide_breath', 'Hơi Thở Thủy Triều', '💧', 0, 'Hạ quái dưới nước trả lại 15 giây không khí.'),
    b('water_walk', 'Đi Trên Nước', '👣', 0, 'Đi bộ trên nước sâu không cần thuyền (không qua được vùng khóa).'),
    b('riptide', 'Sóng Kéo', '🌀', 60, 'Gọi một dòng nước kéo mọi quái thường trong 6 ô về một điểm.')] },
  sylvara: { id: 'sylvara', name: 'Sylvara', title: 'Mẹ Rừng', icon: '🌿', color: '#5fb050', court: 'dawn', domain: 'Sự sống, mùa màng', deeds: { plant: 2, harvest: 4, cure: 6, revive_npc: 15 }, taboo: 'kill_neutral', zone: 'greenwood', rival: 'morrigan', lore: 'Mỗi cánh rừng là một giấc mơ của bà.', blessings: [
    b('beast_peace', 'Hòa Ước Muông Thú', '🦌', 0, 'Thú trung lập và thú rừng không tự tấn công mình.'),
    b('green_thumb', 'Bước Chân Xanh', '🌱', 600, 'Cây trong luống đất quanh mình chín ngay.'),
    b('root_road', 'Đường Rễ', '🌳', 900, 'Bước vào một cây lớn và ra ở cây lớn khác đã đánh dấu.')] },
  durgrim: { id: 'durgrim', name: 'Durgrim', title: 'Thần Lò Rèn', icon: '⚒️', color: '#c07a3a', court: 'dawn', domain: 'Đá, rèn đúc', deeds: { forge: 5, mine: 1, repair: 3, kill_elite: 4 }, taboo: 'break_quest', zone: 'stonehalls', rival: 'vaelor', lore: 'Nhịp búa của ông giữ núi đứng yên.', blessings: [
    b('field_anvil', 'Đe Lưu Động', '🧰', 600, 'Sửa đồ của mình ở bất cứ đâu, tốn nguyên liệu như ở công trình.'),
    b('ore_sense', 'Nghe Quặng', '⛏️', 60, 'Thấy mọi mạch quặng trong 30 ô trong 20 giây.'),
    b('stone_wall', 'Tường Đá Thánh', '🧱', 90, 'Dựng một bức tường 5 ô trong 10 giây.')] },
  nyxara: { id: 'nyxara', name: 'Nyxara', title: 'Nữ thần Đêm', icon: '🌙', color: '#7a6ad0', court: 'dusk', domain: 'Đêm, bí mật', deeds: { kill_night: 2, chest: 6, discover: 8, survive_night: 10 }, taboo: 'none', zone: 'shadow', rival: 'solara', lore: 'Bà giấu mọi thứ, kể cả điều bà biết về Dự án Bình Minh.', blessings: [
    b('night_veil', 'Màn Đêm', '👤', 0, 'Ban đêm và trong bóng tối, quái chỉ nhận ra mình khi còn cách nửa tầm.'),
    b('secret_eye', 'Mắt Bí Mật', '👁️', 120, 'Hiện rương, ghi chép và lối ẩn trong 25 ô.'),
    b('shadow_step', 'Bước Bóng', '🌑', 20, 'Dịch chuyển tới bóng của một mục tiêu trong 7 ô.')] },
  vaelor: { id: 'vaelor', name: 'Vaelor', title: 'Thần Bão Tố', icon: '⚡', color: '#60b0e0', court: 'dusk', domain: 'Bão, chiến trận', deeds: { kill_elite: 6, kill_boss: 30, travel: 1 }, taboo: 'die_boss', zone: 'dragonsky', rival: 'durgrim', lore: 'Ông không nghe lời cầu nguyện, chỉ nghe tiếng giao tranh.', blessings: [
    b('storm_dash', 'Lướt Bão', '💨', 12, 'Lao 4 ô, xuyên qua quái.'),
    b('duel_mark', 'Thách Đấu', '🎯', 45, 'Thách một quái: trong 15 giây nó chỉ đánh mình và mọi quái khác lờ mình đi.'),
    b('sky_wrath', 'Cơn Giận Trời', '🌩️', 120, 'Đánh dấu một vùng, 2 giây sau sét đánh xuống.')] },
  morrigan: { id: 'morrigan', name: 'Morrigan', title: 'Người Đưa Lối', icon: '🕯️', color: '#9a9ab0', court: 'dusk', domain: 'Cái chết, lối qua', deeds: { kill_undead: 2, kill_demon: 2, revive_npc: 15, defend: 15 }, taboo: 'leave_npc_down', zone: 'crypts', rival: 'sylvara', lore: 'Bà không giết ai, chỉ dắt họ đi nốt đoạn đường.', blessings: [
    b('last_words', 'Lời Cuối', '📜', 0, 'Quái tinh anh hạ được để lại lời trăng trối: chỉ một nơi ẩn hoặc điểm yếu của boss gần nhất.'),
    b('soul_guide', 'Hồn Dẫn Đường', '🕊️', 300, 'Gọi một hồn dẫn đường tới mục tiêu nhiệm vụ đang theo dõi.'),
    b('ferry_soul', 'Đổi Một Đoạn Đường', '⚰️', 1800, 'Về ngay cột dịch chuyển đã kết nối gần nhất, kể cả đang đánh nhau.')] },
  ssethis: { id: 'ssethis', name: 'Ssethis', title: 'Mẹ Rắn', icon: '🐍', color: '#90a040', court: 'dusk', domain: 'Độc, trí tuệ', deeds: { brew: 5, cure: 4, kill_elite: 4, harvest: 1 }, taboo: 'break_quest', zone: 'serpent', rival: 'thalor', lore: 'Chất độc và thuốc chỉ khác nhau ở liều lượng.', blessings: [
    b('venom_edge', 'Lột Da', '🐍', 90, 'Xóa mọi hiệu ứng xấu, để lại một lớp da làm mồi nhử 4 giây.'),
    b('field_alchemy', 'Vạc Bỏ Túi', '⚗️', 300, 'Pha thuốc ở bất cứ đâu như đứng cạnh Phòng giả kim cấp cao nhất mình có.'),
    b('stone_gaze', 'Ánh Nhìn Hóa Đá', '👁️', 60, 'Quái thường đang nhìn mình trong 5 ô hóa đá 3 giây.')] },
};
export const GOD_ORDER = Object.keys(GODS) as GodId[];
export const FALLEN_GODS: Record<FallenGodId, { name: string; title: string; icon: string; seal: string; lore: string }> = {
  morvath: { name: 'Morvath', title: 'Kẻ Nuốt Lời Thề', icon: '💔', seal: 'Ấn Lời Thề', lore: 'Từng là thần của lời hứa, tới khi ông giữ nó bằng mọi giá.' },
  ishkara: { name: 'Ishkara', title: 'Lửa Không Tắt', icon: '🔥', seal: 'Ấn Tro', lore: 'Muốn sưởi ấm cả thế giới và thiêu nó.' },
  belthas: { name: 'Belthas', title: 'Tiếng Vọng Rỗng', icon: '🌀', seal: 'Ấn Lặng', lore: 'Thần của ký ức, đã quên chính mình.' },
};
export const PLEDGE_LEVEL = 12;
export const FAVOUR_MAX = 1000;
export const FAVOUR_DAY = 80;
/** Favour needed for trial 1, 2, 3 and the character level each asks for. */
export const TRIAL_AT = [150, 450, 900] as const;
export const TRIAL_LEVEL = [15, 40, 75] as const;
export const CORRUPT_PER_SEC = 1.5;
export const CORRUPT_CLEANSE_PER_SEC = 12;
/** C2S / S2C view of the player's faith. */
export interface FaithView {
  patron: GodId | null;
  favour: Partial<Record<GodId, number>>;
  /** Trials won per god 0..3. */
  rank: Partial<Record<GodId, number>>;
  blessing: string | null;
  /** performance: seconds until the active blessing is ready. */
  ready: number;
  today: number;
  /** The shrine or temple within reach: its god, or 'any' (missing = none near: pledge, bless and trial are refused). */
  shrine?: GodId | 'any';
  /** The patron's next trial: what it asks, and why it cannot start now (missing why = it can). `run` = it is going on. */
  trial?: { n: 1 | 2 | 3; name: string; desc: string; why?: string; run?: { text: string; left?: number } };
  /** Blessings of a duration (field_anvil, field_alchemy, dawn_ward, duel_mark): seconds they still run. */
  active?: number;
  /** root_road: a tree is marked. */
  marked?: boolean;
  /** The legendary quest of the patron's court (server gods.ts); missing = not open to this player. `can` = button text, `why` = why not now. */
  legend?: { name: string; step: string; text: string; can?: string; why?: string; holder: GodCourt | null };
  /** Fallen seals 0..100 % (100 = restored). `near`: the seal within reach, what it still takes, and whether the player has any of it. */
  seals?: Record<FallenGodId, number>;
  nearSeal?: { id: FallenGodId; needs: { item: ItemId; qty: number }[]; can: boolean };
}

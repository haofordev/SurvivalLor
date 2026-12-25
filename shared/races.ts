/*
 * Races (2026-12-23). Contract. A race is a people, never a monster list: hostile members belong to outlaw groups (factions.ts
 * OUTLAWS) and fight as monster kinds; everybody else is an NPC with a home, a job and a schedule.
 *
 * - NPCs: NpcState.race (missing = human), explicit gender / age group (NpcState.g / ages come from generation, not from the Vietnamese
 *   honorific, for every race but human). Every NPC is an adult: RaceDef.ages all start at 22 or more. Slimes, goblins and dwarves are
 *   drawn small or round but with adult faces and clothes; romance (datable) needs ageGroup young / middle and RaceDef.romance.
 * - Players choose a race with their look at character creation (Look.race, missing = human, C2S setLook), fixed for that character.
 *   It gives ONE small perk (RacePerk) and a different starting reputation (FactionDef.start by race); classes, stats and gear are the same.
 * - Portrait files: "<race>_<role>_<m|f>[n][_<mood>]", then "<race>_any_<m|f>…"; no race prefix = human (client ui/portrait).
 * - Building looks: RaceDef.arch → SiteBuilding.style.
 */
export type RaceId = 'human' | 'elf' | 'dwarf' | 'goblin' | 'fairy' | 'slime' | 'dragonkin' | 'undead' | 'vampire' | 'demon' | 'lamia' | 'atlantean' | 'celestial';
/** One painter each on the client (art/exteriors.ts), rooms use the matching floor / wall styles. */
export type ArchStyle = 'human' | 'treehouse' | 'dwarfhall' | 'burrow' | 'crystal' | 'dragonstone' | 'crypt' | 'gothic' | 'infernal' | 'serpent' | 'coral' | 'divine';

export type RacePerkId =
  | 'learner' | 'forager' | 'miner' | 'haggler' | 'soft_body' | 'heat_blood' | 'cold_flesh' | 'night_eyes' | 'ember_soul' | 'venom_blood' | 'gills' | 'fairy_dust' | 'none';
export const RACE_PERKS: Record<RacePerkId, { name: string; desc: string; v: number }> = {
  fairy_dust: { name: 'Bụi tiên', desc: 'Hồi thể lực nhanh hơn 8%.', v: 0.08 },
  none: { name: '', desc: '', v: 0 },
  learner: { name: 'Ham học', desc: '+5% XP.', v: 0.05 },
  forager: { name: 'Con của rừng', desc: 'Hái lượm và đốn cây: 8% được thêm một đơn vị.', v: 0.08 },
  miner: { name: 'Tay búa', desc: 'Đập đá và quặng: 8% được thêm một đơn vị.', v: 0.08 },
  haggler: { name: 'Mặc cả', desc: 'Mua của NPC rẻ hơn 5%.', v: 0.05 },
  soft_body: { name: 'Thân mềm', desc: 'Khát chậm hơn 15%.', v: 0.15 },
  heat_blood: { name: 'Máu rồng', desc: 'Ấm hơn 4 °C khi lạnh.', v: 4 },
  cold_flesh: { name: 'Xác lạnh', desc: 'Đói chậm hơn 15%.', v: 0.15 },
  night_eyes: { name: 'Mắt đêm', desc: 'Nhìn xa hơn 2 ô trong bóng tối.', v: 2 },
  ember_soul: { name: 'Hồn lửa', desc: 'Dung nham và bỏng đau ít hơn 20%.', v: 0.2 },
  venom_blood: { name: 'Máu độc', desc: 'Độc đau ít hơn 30%.', v: 0.3 },
  gills: { name: 'Mang cá', desc: 'Nín thở dưới nước lâu hơn 50%.', v: 0.5 },
};

export type NpcAgeName = 'young' | 'middle' | 'old';
export interface RaceDef {
  id: RaceId;
  name: string;
  /** The people, e.g. "tộc Elf". */
  people: string;
  icon: string;
  lore: string;
  culture: string;
  arch: ArchStyle;
  playable: boolean;
  perk: RacePerkId;
  /** Years of each age group [from, span]; every one 22+. */
  ages: Record<NpcAgeName, [number, number]>;
  romance: boolean;
  /** Awake at night instead of by day (NPC schedules shift by 12 h). */
  nocturnal?: boolean;
  /** Multipliers on NPC_ROLE_DEFS. */
  stats: { hp: number; dmg: number; speed: number };
  /** Drawing height (1 = human). */
  height: number;
  /** Skin colours a player may choose (client race painter); index = Look.skin. */
  skins: string[];
}
const adult: RaceDef['ages'] = { young: [22, 13], middle: [35, 15], old: [62, 17] };
export const RACES: Record<RaceId, RaceDef> = {
  human: { id: 'human', name: 'Người', people: 'loài người', icon: '🧑', lore: 'Dựng lại làng mạc từ đống đổ nát sau Dự án Bình Minh.', culture: 'Đồng ruộng, tường thành, phường hội.', arch: 'human', playable: true, perk: 'learner', ages: adult, romance: true, stats: { hp: 1, dmg: 1, speed: 1 }, height: 1, skins: ['#f2d0b0', '#e0b088', '#b98058', '#7d5236'] },
  elf: { id: 'elf', name: 'Elf', people: 'tộc Elf', icon: '🧝', lore: 'Canh giữ Cây Mẹ từ trước khi có con người.', culture: 'Nhạc, cung tên, nhà trên thân cây sống.', arch: 'treehouse', playable: true, perk: 'forager', ages: { young: [90, 80], middle: [220, 200], old: [600, 300] }, romance: true, stats: { hp: 0.9, dmg: 1.1, speed: 1.08 }, height: 1.04, skins: ['#f6e3cf', '#ead0b4', '#cfae8a', '#a7c08e'] },
  dwarf: { id: 'dwarf', name: 'Người lùn', people: 'tộc người lùn', icon: '⚒️', lore: 'Tạc cả một vương quốc trong lòng núi.', culture: 'Rèn, bia, lời thề khắc lên đá.', arch: 'dwarfhall', playable: true, perk: 'miner', ages: { young: [40, 30], middle: [90, 60], old: [200, 80] }, romance: true, stats: { hp: 1.25, dmg: 1.05, speed: 0.9 }, height: 0.8, skins: ['#eabf98', '#d39d72', '#a8734d', '#8a8078'] },
  goblin: { id: 'goblin', name: 'Yêu tinh', people: 'tộc yêu tinh', icon: '👺', lore: 'Đào hang, buôn bán và không vứt đi thứ gì.', culture: 'Chợ trời, máy móc chắp vá, nấm.', arch: 'burrow', playable: true, perk: 'haggler', ages: { young: [22, 10], middle: [32, 14], old: [50, 15] }, romance: true, stats: { hp: 0.8, dmg: 1, speed: 1.12 }, height: 0.78, skins: ['#8fae55', '#6f9446', '#a9a457', '#5f8a6a'] },
  fairy: { id: 'fairy', name: 'Tiên', people: 'tộc Tiên', icon: '🧚', lore: 'Nở ra cùng hoa đêm trên Cây Mẹ, sống chung với tộc Elf từ thuở đầu.', culture: 'Vườn treo, đèn đom đóm, những món quà nhỏ.', arch: 'treehouse', playable: true, perk: 'fairy_dust', ages: { young: [40, 50], middle: [110, 90], old: [320, 150] }, romance: true, stats: { hp: 0.8, dmg: 1, speed: 1.1 }, height: 0.9, skins: ['#f8dcc8', '#e8c0a0', '#d8c8f0', '#c0e0c0'] },
  slime: { id: 'slime', name: 'Slime', people: 'tộc Slime', icon: '💧', lore: 'Sinh ra từ pha lê và nước, học lấy hình người để trò chuyện.', culture: 'Vườn pha lê, hồ chung, tiếng ngân.', arch: 'crystal', playable: true, perk: 'soft_body', ages: { young: [30, 40], middle: [80, 60], old: [180, 90] }, romance: true, stats: { hp: 1.3, dmg: 0.8, speed: 0.9 }, height: 0.92, skins: ['#6fd0e0', '#8fe0a0', '#c79af0', '#f0a0c0'] },
  dragonkin: { id: 'dragonkin', name: 'Long nhân', people: 'Long tộc', icon: '🐲', lore: 'Dòng máu của Long Mẫu, giữ những đỉnh núi lửa.', culture: 'Danh dự, đấu trường, kho báu gia tộc.', arch: 'dragonstone', playable: true, perk: 'heat_blood', ages: { young: [50, 60], middle: [140, 100], old: [400, 200] }, romance: true, stats: { hp: 1.3, dmg: 1.2, speed: 0.95 }, height: 1.1, skins: ['#c0583a', '#4a7a9a', '#5a8a4a', '#d8c9a8'] },
  undead: { id: 'undead', name: 'Vong nhân', people: 'người chết tỉnh thức', icon: '💀', lore: 'Những người chết còn nhớ mình là ai.', culture: 'Nghi lễ, thư viện mộ, hoa linh hồn.', arch: 'crypt', playable: true, perk: 'cold_flesh', ages: { young: [120, 100], middle: [300, 200], old: [700, 300] }, romance: false, nocturnal: true, stats: { hp: 1, dmg: 1, speed: 0.92 }, height: 1, skins: ['#e6e0cc', '#c9c4ae', '#9fb0a0', '#8f8aa0'] },
  vampire: { id: 'vampire', name: 'Ma cà rồng', people: 'Huyết tộc', icon: '🧛', lore: 'Quý tộc của xứ tuyết, uống rượu huyết hoa thay cho máu.', culture: 'Vũ hội, lâu đài, luật danh dự.', arch: 'gothic', playable: true, perk: 'night_eyes', ages: { young: [110, 90], middle: [260, 200], old: [800, 400] }, romance: true, nocturnal: true, stats: { hp: 1, dmg: 1.2, speed: 1.05 }, height: 1.03, skins: ['#efe2e0', '#dccbd0', '#c4b0ba', '#a58f9a'] },
  demon: { id: 'demon', name: 'Quỷ', people: 'quỷ tộc', icon: '😈', lore: 'Triều đình của khế ước: lời hứa là luật.', culture: 'Tòa khế ước, nhà hát, lò ấn chú. Gồm cả Succubus và Incubus, bậc thầy về giấc mơ.', arch: 'infernal', playable: true, perk: 'ember_soul', ages: { young: [130, 100], middle: [320, 200], old: [900, 500] }, romance: true, stats: { hp: 1.1, dmg: 1.15, speed: 1 }, height: 1.05, skins: ['#c86a6a', '#9a5a8a', '#e0b0a8', '#6a5a8a'] },
  lamia: { id: 'lamia', name: 'Lamia', people: 'tộc Lamia', icon: '🐍', lore: 'Con cháu của Nữ thần Rắn, giữ mạch nước dưới sa mạc.', culture: 'Độc dược, vũ điệu nghi lễ, đền cổ.', arch: 'serpent', playable: true, perk: 'venom_blood', ages: { young: [35, 30], middle: [80, 60], old: [190, 80] }, romance: true, stats: { hp: 1.1, dmg: 1.1, speed: 1 }, height: 1.06, skins: ['#d8b07a', '#a8794a', '#7a9a5a', '#5a8a8a'] },
  atlantean: { id: 'atlantean', name: 'Người Atlantis', people: 'tộc Atlantis', icon: '🔱', lore: 'Kinh thành chìm xuống, còn họ học cách thở trong nước. Gồm cả người cá ở Rạn San Hô.', culture: 'Bản đồ dòng chảy, ngọc trai, đền thủy triều.', arch: 'coral', playable: true, perk: 'gills', ages: { young: [40, 40], middle: [100, 80], old: [260, 120] }, romance: true, stats: { hp: 1.05, dmg: 1.05, speed: 1 }, height: 1.02, skins: ['#bfe0e0', '#7fb8c8', '#5a8ab0', '#d8c0b0'] },
  celestial: { id: 'celestial', name: 'Thiên sứ', people: 'Thiên tộc', icon: '👼', lore: 'Người phục vụ các vị thần, không già và ít cười.', culture: 'Thử thách, cân công lý, thánh ca.', arch: 'divine', playable: false, perk: 'none', ages: { young: [500, 400], middle: [1500, 900], old: [4000, 2000] }, romance: false, stats: { hp: 1.4, dmg: 1.3, speed: 1.05 }, height: 1.08, skins: ['#f8ecd8', '#e6cfae', '#b08a68', '#8a6a52'] },
};
export const RACE_ORDER = Object.keys(RACES) as RaceId[];
export const PLAYABLE_RACES = RACE_ORDER.filter((r) => RACES[r].playable);
export const raceOf = (x: { race?: RaceId } | undefined | null): RaceId => x?.race ?? 'human';

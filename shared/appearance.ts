/*
 * How a person looks (character rework 2026-12-25). Contract of the server, the client painters and the character screens.
 *
 * Three things stay apart:
 *   1. Gear        what is worn for its numbers (equipment.ts, gear.ts). Never read by the painters directly.
 *   2. Look        the person: race, body, skin, face, eyes, hair, beard, marks, race features. Free to change, except the race.
 *   3. Wardrobe    cosmetics laid over the gear, one per CosSlot, plus which worn gear is hidden. No numbers, ever.
 * `appearanceOf` puts the three together into an Appearance: the only thing a painter needs. It is pure, so both sides and the tests can use it.
 *
 * Layers, back to front as the painter's depth buffer sorts them per pixel: body, skin, face, hair, race features, clothes, armor pieces,
 * cosmetic outfit, held things, accessories, back pieces, aura. Because every layer has real depth on one rig, turning the figure never needs
 * another drawing order.
 *
 * Adding a style = one more entry at the END of a list below (saves hold indices). Adding a cosmetic = one line in COSMETICS.
 */
import type { ClassArt, SkillFx } from './class/types';
import type { RaceId } from './races';
import type { ClassId, ItemId, Look } from './types';

// ---------------------------------------------------------------- look

/** Eye colours (index Look.eyes). Races with glowing eyes have their own list (RACE_EYES). */
export const LOOK_EYES = ['#5a3820', '#2f6fb0', '#3f8a4a', '#8a6a2a', '#6a5a9a', '#b04a5a', '#5a6a72', '#d08a2a', '#2f9a9a', '#1f1a22'];
/** Shape of eyes, brows and mouth (index Look.face). */
export const LOOK_FACES = ['Điềm tĩnh', 'Sắc sảo', 'Dịu dàng', 'Cương nghị', 'Tinh nghịch', 'Mơ màng'];
/** Marks on the face (index Look.mark). */
export const LOOK_MARKS = ['Không', 'Tàn nhang', 'Sẹo qua mắt', 'Sẹo má', 'Nốt ruồi', 'Vệt chiến', 'Hình xăm', 'Má hồng'];
/** Beards (index Look.beard), men only. */
export const LOOK_BEARDS = ['Không', 'Lún phún', 'Ria mép', 'Râu dê', 'Quai nón', 'Râu dài'];

export interface RaceFeature {
  name: string;
  options: string[];
}
/** Up to two features only this race has: Look.feat and Look.pat are indices into them. */
export const RACE_FEATURES: Record<RaceId, RaceFeature[]> = {
  human: [{ name: 'Phụ kiện', options: ['Không', 'Khăn quàng', 'Khuyên tai', 'Băng trán'] }],
  elf: [{ name: 'Tai', options: ['Dài', 'Vừa', 'Rủ'] }, { name: 'Trang sức rừng', options: ['Vòng lá', 'Hoa cài', 'Nhánh cây', 'Không'] }],
  dwarf: [{ name: 'Râu và bím', options: ['Dài', 'Chẻ đôi', 'Vuông'] }, { name: 'Phụ kiện', options: ['Vòng kim loại', 'Kính thợ rèn', 'Vòng đá quý'] }],
  goblin: [{ name: 'Tai', options: ['Dài', 'Rách', 'Cụp'] }, { name: 'Phụ kiện', options: ['Khuyên vàng', 'Kính lồi', 'Răng nanh'] }],
  fairy: [{ name: 'Cánh', options: ['Bướm', 'Chuồn chuồn', 'Cánh lá'] }, { name: 'Trên đầu', options: ['Râu bướm', 'Vòng hoa', 'Sừng nụ'] }],
  slime: [{ name: 'Dáng đầu', options: ['Giọt nước', 'Tai mèo', 'Vương miện'] }, { name: 'Lõi', options: ['Tròn', 'Sao', 'Tinh thể'] }],
  dragonkin: [{ name: 'Sừng', options: ['Vuốt ngược', 'Thẳng', 'Xoắn'] }, { name: 'Đuôi', options: ['Gai', 'Vây lửa', 'Chùy'] }],
  undead: [{ name: 'Dấu vết', options: ['Mặt xương', 'Vết khâu', 'Nứt sọ'] }, { name: 'Linh hồn', options: ['Lửa hồn', 'Khăn liệm', 'Không'] }],
  vampire: [{ name: 'Áo khoác', options: ['Cổ cao', 'Cánh dơi', 'Khăn ren'] }, { name: 'Trâm cài', options: ['Hồng ngọc', 'Thập tự bạc', 'Hoa hồng'] }],
  demon: [{ name: 'Sừng', options: ['Cong lên', 'Sừng dê', 'Một sừng'] }, { name: 'Cánh và đuôi', options: ['Cả hai', 'Chỉ đuôi', 'Chỉ cánh'] }],
  lamia: [{ name: 'Hoa văn vảy', options: ['Vân thoi', 'Khoang', 'Trơn'] }, { name: 'Trên đầu', options: ['Mang bành', 'Vòng vàng', 'Mạng che'] }],
  atlantean: [{ name: 'Vây', options: ['Quạt', 'Gai', 'San hô'] }, { name: 'Vệt sáng', options: ['Sọc', 'Đốm', 'Xoáy'] }],
  celestial: [{ name: 'Hào quang', options: ['Vòng', 'Tia', 'Hai vòng'] }],
};
/** The largest index allowed per optional Look field. */
export const lookSizes = (race: RaceId): Record<'eyes' | 'face' | 'mark' | 'beard' | 'feat' | 'pat', number> => ({
  eyes: LOOK_EYES.length, face: LOOK_FACES.length, mark: LOOK_MARKS.length, beard: LOOK_BEARDS.length,
  feat: RACE_FEATURES[race][0]?.options.length ?? 1, pat: RACE_FEATURES[race][1]?.options.length ?? 1,
});

// ---------------------------------------------------------------- outfits

/** Clothing recipe: a class outfit (ClassArt) or one of the cuts below. Colours do the rest, so one cut gives many outfits. */
export type OutfitCut = ClassArt['body'] | 'tunic' | 'coat' | 'gown' | 'noble' | 'wrap' | 'leaf' | 'shell' | 'shroud';
export interface OutfitArt extends Omit<ClassArt, 'body'> {
  body: OutfitCut;
  /** Second cloth colour (shirt under the coat, sleeves, lining); missing = derived from main and trim. */
  under?: string;
  /** Which of the 4 patterns of the cut; missing = picked from the colours. */
  pat?: number;
}

/** What each people wears without a class or a cosmetic outfit: two looks, chosen by the body. */
export const RACE_OUTFITS: Record<RaceId, { m: OutfitArt; f: OutfitArt }> = {
  human: { m: { body: 'tunic', main: '#7a5a38', trim: '#d8b878', under: '#d8c8a0', head: 'none', pat: 0 }, f: { body: 'tunic', main: '#6a7a4a', trim: '#e0c890', under: '#e8dcc0', head: 'none', pat: 1 } },
  elf: { m: { body: 'leaf', main: '#4f7a3a', trim: '#e0d080', under: '#e8e4cc', head: 'none', pat: 0 }, f: { body: 'leaf', main: '#6a9a5a', trim: '#f0e0a0', under: '#f0ecd8', head: 'none', pat: 1 } },
  dwarf: { m: { body: 'tunic', main: '#7a3a2a', trim: '#d0a040', under: '#5a4a40', head: 'none', shoulders: 'small', pat: 2 }, f: { body: 'tunic', main: '#3f5a7a', trim: '#d8a848', under: '#d8c8a8', head: 'none', shoulders: 'small', pat: 2 } },
  goblin: { m: { body: 'tunic', main: '#8a6a3a', trim: '#c84a3a', under: '#5a5a3a', head: 'none', pat: 3 }, f: { body: 'tunic', main: '#7a4a6a', trim: '#e0b040', under: '#c8b088', head: 'none', pat: 3 } },
  fairy: { m: { body: 'leaf', main: '#7a5ab0', trim: '#f0e0ff', under: '#d8f0d0', head: 'none', pat: 2 }, f: { body: 'leaf', main: '#d87aa8', trim: '#fff0c0', under: '#fff0f6', head: 'none', pat: 3 } },
  slime: { m: { body: 'wrap', main: '#f0f4f8', trim: '#5ab0d8', under: '#cfeaf4', head: 'none', pat: 0 }, f: { body: 'gown', main: '#e8f4fa', trim: '#8a7ae0', under: '#ffffff', head: 'none', pat: 0 } },
  dragonkin: { m: { body: 'wrap', main: '#7a2a20', trim: '#e8b040', under: '#3a2420', head: 'none', shoulders: 'spikes', pat: 1 }, f: { body: 'wrap', main: '#2f4a6a', trim: '#f0c060', under: '#e8d8c0', head: 'none', shoulders: 'spikes', pat: 1 } },
  undead: { m: { body: 'shroud', main: '#4a5268', trim: '#8fd8c8', under: '#a8a48e', head: 'none', pat: 0 }, f: { body: 'shroud', main: '#5a4a68', trim: '#9fe0d0', under: '#c0b8a4', head: 'none', pat: 1 } },
  vampire: { m: { body: 'noble', main: '#3a2430', trim: '#c82a44', under: '#f0e8e4', head: 'none', pat: 0 }, f: { body: 'gown', main: '#5a1a2c', trim: '#d8b0a0', under: '#2a1c28', head: 'none', pat: 1 } },
  demon: { m: { body: 'coat', main: '#4a2850', trim: '#f0a040', under: '#2a1a2c', head: 'none', pat: 1 }, f: { body: 'coat', main: '#6a2040', trim: '#f0b860', under: '#2c1a2a', head: 'none', pat: 2 } },
  lamia: { m: { body: 'wrap', main: '#e8d8b0', trim: '#d8a030', under: '#2a7a78', head: 'none', pat: 2 }, f: { body: 'wrap', main: '#2f8a84', trim: '#e8b840', under: '#f0e4c4', head: 'none', pat: 3 } },
  atlantean: { m: { body: 'shell', main: '#2a6a8a', trim: '#f0dcc0', under: '#9fe0dc', head: 'none', pat: 0 }, f: { body: 'shell', main: '#3a9a9a', trim: '#f8c8b8', under: '#e8fcf4', head: 'none', pat: 1 } },
  celestial: { m: { body: 'gown', main: '#f4f0e4', trim: '#e0b850', under: '#dce8f4', head: 'none', pat: 2 }, f: { body: 'gown', main: '#fbf6ea', trim: '#e8c468', under: '#e4ecf8', head: 'none', pat: 3 } },
};

// ---------------------------------------------------------------- cosmetics

/** One thing worn per slot. Hair styles and hair colours are part of the Look (free), weapon = a skin over whatever weapon is held. */
export const COS_SLOTS = ['outfit', 'head', 'face', 'hands', 'feet', 'cloak', 'back', 'jewel', 'weapon', 'aura'] as const;
export type CosSlot = (typeof COS_SLOTS)[number];
export const COS_SLOT_NAMES: Record<CosSlot, { name: string; icon: string }> = {
  outfit: { name: 'Trang phục', icon: '👗' }, head: { name: 'Mũ nón', icon: '🎩' }, face: { name: 'Trên mặt', icon: '👓' }, hands: { name: 'Găng tay', icon: '🧤' },
  feet: { name: 'Giày', icon: '👢' }, cloak: { name: 'Áo choàng', icon: '🧥' }, back: { name: 'Sau lưng', icon: '🎒' }, jewel: { name: 'Trang sức', icon: '📿' },
  weapon: { name: 'Vỏ vũ khí', icon: '⚔️' }, aura: { name: 'Hào quang', icon: '✨' },
};

/** Shapes the painters know (art/fashion.ts): a new cosmetic of a known shape needs no code. */
export type CosShape =
  | 'beret' | 'tricorn' | 'tophat' | 'ribbon' | 'flowers' | 'tiara' | 'straw' | 'cap' | 'veil' | 'hood' | 'santa'
  | 'glasses' | 'eyepatch' | 'halfmask' | 'scarf'
  | 'gloves' | 'gauntlets' | 'boots' | 'heels' | 'greaves'
  | 'cape' | 'shortcape' | 'furcape'
  | 'butterfly' | 'angel' | 'bat' | 'satchel' | 'lute' | 'banner' | 'bow'
  | 'necklace' | 'earrings' | 'pearls'
  | 'tint' | 'aura';

export interface CosmeticDef {
  id: string;
  slot: CosSlot;
  name: string;
  icon: string;
  desc: string;
  /** outfit slot: the recipe. */
  art?: OutfitArt;
  /** Every other slot. */
  shape?: CosShape;
  main?: string;
  trim?: string;
  /** aura and weapon slots: the element whose light it borrows. */
  fx?: SkillFx;
  /** Only these races; others wear `instead`, or nothing. */
  races?: RaceId[];
  instead?: string;
  /** Character level it opens at (missing = from the start). */
  level?: number;
  /** Seasonal costume: the name of its season. A label only: nothing is taken away when the season ends. */
  season?: string;
}
const outfit = (id: string, name: string, icon: string, desc: string, art: OutfitArt, more: Partial<CosmeticDef> = {}): CosmeticDef => ({ id, slot: 'outfit', name, icon, desc, art, ...more });
const piece = (id: string, slot: CosSlot, shape: CosShape, name: string, icon: string, main: string, trim: string, more: Partial<CosmeticDef> = {}): CosmeticDef => ({ id, slot, shape, name, icon, desc: '', main, trim, ...more });

export const COSMETICS: CosmeticDef[] = [
  // outfits everybody can wear
  outfit('traveler', 'Lữ khách', '🧳', 'Áo khoác da bên ngoài sơ mi, hợp đường xa.', { body: 'coat', main: '#6a4a30', trim: '#d8b070', under: '#e8dcc0', head: 'none', pat: 0 }),
  outfit('villager', 'Dân làng', '🏡', 'Áo vải giản dị ngày thường.', { body: 'tunic', main: '#5a7a9a', trim: '#e8e0c8', under: '#f0e8d4', head: 'none', pat: 1 }),
  outfit('ranger', 'Người gác rừng', '🌲', 'Áo xanh rêu, dây chéo vai.', { body: 'leather', main: '#4a6238', trim: '#c8b060', head: 'none' }),
  outfit('scholar', 'Học giả', '📚', 'Áo dài có dải lụa trước ngực.', { body: 'gown', main: '#3a4a7a', trim: '#e0c060', under: '#e8e8f0', head: 'none', pat: 2 }),
  outfit('noble_blue', 'Quý tộc xanh', '🎩', 'Áo gi-lê thêu, cổ ren.', { body: 'noble', main: '#2f4a8a', trim: '#e8c860', under: '#f4f0e8', head: 'none', pat: 0 }, { level: 10 }),
  outfit('noble_wine', 'Quý tộc rượu vang', '🍷', 'Áo đuôi tôm đỏ sẫm.', { body: 'noble', main: '#7a2038', trim: '#f0d090', under: '#f0e8e0', head: 'none', pat: 1 }, { level: 20 }),
  outfit('ball_gown', 'Dạ hội', '💃', 'Váy dài nhiều lớp.', { body: 'gown', main: '#8a4a9a', trim: '#f4d8f0', under: '#f8f0fa', head: 'none', pat: 0 }, { level: 15 }),
  outfit('desert', 'Du mục sa mạc', '🏜️', 'Vải quấn nhiều lớp, dây vàng.', { body: 'wrap', main: '#e0c890', trim: '#c86a2a', under: '#8a4a2a', head: 'none', pat: 0 }, { level: 10 }),
  outfit('captain', 'Thuyền trưởng', '⚓', 'Áo khoác xanh biển, cúc vàng.', { body: 'coat', main: '#24406a', trim: '#e8c050', under: '#f0ece0', head: 'none', pat: 2 }, { level: 25 }),
  outfit('blossom', 'Hoa anh đào', '🌸', 'Vải hồng nhạt, viền trắng.', { body: 'gown', main: '#e8a0b8', trim: '#ffffff', under: '#fff0f4', head: 'none', pat: 3 }, { season: 'Mùa xuân' }),
  outfit('winter_fest', 'Đêm đông', '🎄', 'Áo đỏ viền lông trắng.', { body: 'coat', main: '#b02a30', trim: '#fafafa', under: '#2f6a3a', head: 'none', pat: 3 }, { season: 'Mùa đông' }),
  outfit('harvest', 'Lễ hội mùa thu', '🎃', 'Áo cam và tím than.', { body: 'tunic', main: '#c86a24', trim: '#4a2a5a', under: '#3a2a3a', head: 'none', pat: 3 }, { season: 'Mùa thu' }),
  outfit('hero', 'Anh hùng ca', '🏅', 'Giáp trắng vàng trong tranh kính.', { body: 'plate', main: '#e8e8f0', trim: '#e0b040', head: 'none', back: 'cape', shoulders: 'big' }, { level: 40 }),
  outfit('starlight', 'Ánh sao', '🌠', 'Áo choàng dệt từ trời đêm.', { body: 'robe', main: '#24285a', trim: '#c8d8ff', head: 'none', aura: 'star' }, { level: 60 }),
  // outfits of one people; `instead` keeps the idea for the others
  outfit('elf_court', 'Triều phục Lunaril', '🌿', 'Lụa lá thêu chỉ vàng.', { body: 'leaf', main: '#2f6a4a', trim: '#f0d880', under: '#f4f0dc', head: 'none', pat: 1 }, { races: ['elf', 'fairy'], instead: 'ranger', level: 5 }),
  outfit('dwarf_master', 'Thợ cả Khazgrim', '⚒️', 'Tạp dề da khảm đồng.', { body: 'tunic', main: '#4a4a52', trim: '#e09a3a', under: '#8a4a2a', head: 'none', shoulders: 'big', pat: 2 }, { races: ['dwarf', 'goblin', 'human'], instead: 'traveler', level: 5 }),
  outfit('valmora', 'Dạ tiệc Valmora', '🥀', 'Đen và đỏ thẫm, cổ cao.', { body: 'noble', main: '#241c28', trim: '#d02840', under: '#8a1a30', head: 'none', pat: 1 }, { races: ['vampire', 'undead', 'demon'], instead: 'noble_wine', level: 5 }),
  outfit('nagarath', 'Tư tế Nagarath', '🐍', 'Vải trắng, vàng và ngọc lam.', { body: 'wrap', main: '#f4ecd8', trim: '#e0a828', under: '#1f8a8a', head: 'none', pat: 3 }, { races: ['lamia', 'dragonkin'], instead: 'desert', level: 5 }),
  outfit('tide_court', 'Triều phục thủy triều', '🐚', 'Vỏ sò, san hô và ngọc trai.', { body: 'shell', main: '#1f4a7a', trim: '#ffb8a0', under: '#c8f4f0', head: 'none', pat: 1 }, { races: ['atlantean', 'slime'], instead: 'ball_gown', level: 5 }),
  outfit('grave_king', 'Vua mộ cổ', '👑', 'Vải liệm hoàng gia.', { body: 'shroud', main: '#2a3050', trim: '#d8c070', under: '#8a8a9a', head: 'none', pat: 1 }, { races: ['undead', 'vampire'], instead: 'scholar', level: 5 }),
  // head
  piece('beret', 'head', 'beret', 'Mũ nồi', '🎨', '#8a2a3a', '#e8d8b0'),
  piece('straw_hat', 'head', 'straw', 'Nón rơm', '👒', '#e0c878', '#b04a3a'),
  piece('tricorn', 'head', 'tricorn', 'Mũ ba góc', '🏴', '#3a2a24', '#e0b848', { level: 10 }),
  piece('top_hat', 'head', 'tophat', 'Mũ chóp cao', '🎩', '#26222c', '#b02a3a', { level: 15 }),
  piece('ribbon', 'head', 'ribbon', 'Nơ lụa', '🎀', '#d8486a', '#ffd0dc'),
  piece('flower_crown', 'head', 'flowers', 'Vòng hoa', '🌼', '#f0a0b8', '#f8e070'),
  piece('tiara', 'head', 'tiara', 'Vương miện nhỏ', '👑', '#e8c860', '#6ac0f0', { level: 20 }),
  piece('veil', 'head', 'veil', 'Mạng che đầu', '🧕', '#e8e0f0', '#c0a0e0', { level: 5 }),
  piece('traveler_hood', 'head', 'hood', 'Mũ trùm lữ khách', '👤', '#5a4a3a', '#c8a870'),
  piece('festive_hat', 'head', 'santa', 'Mũ đêm đông', '🎅', '#c02a30', '#ffffff', { season: 'Mùa đông' }),
  // face
  piece('round_glasses', 'face', 'glasses', 'Kính tròn', '👓', '#c8a048', '#d8f0ff'),
  piece('eyepatch', 'face', 'eyepatch', 'Bịt mắt', '🏴', '#221c22', '#8a6a3a'),
  piece('masquerade', 'face', 'halfmask', 'Mặt nạ dạ hội', '🎭', '#f0e8f0', '#d8a840', { level: 10 }),
  piece('red_scarf', 'face', 'scarf', 'Khăn quàng đỏ', '🧣', '#c0303a', '#f0d0a0'),
  // hands and feet
  piece('silk_gloves', 'hands', 'gloves', 'Găng lụa', '🧤', '#f0ecf4', '#c8b8e0'),
  piece('dark_gauntlets', 'hands', 'gauntlets', 'Bao tay thép đen', '🥊', '#3a3a48', '#c04040', { level: 10 }),
  piece('tall_boots', 'feet', 'boots', 'Ủng cao cổ', '👢', '#4a2c1c', '#d0a860'),
  piece('dance_shoes', 'feet', 'heels', 'Giày khiêu vũ', '👠', '#b03050', '#f0d0d8'),
  piece('dark_greaves', 'feet', 'greaves', 'Ủng thép đen', '🦿', '#3a3a48', '#c04040', { level: 10 }),
  // cloak and back
  piece('red_cape', 'cloak', 'cape', 'Áo choàng đỏ', '🦸', '#a02430', '#e8c060'),
  piece('moss_mantle', 'cloak', 'shortcape', 'Khoác vai rêu', '🍃', '#4a6a3a', '#d8d090'),
  piece('fur_mantle', 'cloak', 'furcape', 'Khoác lông thú', '🐺', '#6a5a50', '#f0e8dc', { level: 15 }),
  piece('butterfly_wings', 'back', 'butterfly', 'Cánh bướm', '🦋', '#6ab0f0', '#f4d0ff', { level: 20 }),
  piece('angel_wings', 'back', 'angel', 'Cánh lông vũ', '👼', '#f8f4ec', '#e8c870', { level: 40 }),
  piece('bat_wings', 'back', 'bat', 'Cánh dơi', '🦇', '#5a2438', '#2a1820', { level: 40 }),
  piece('lute', 'back', 'lute', 'Đàn sau lưng', '🎸', '#b0743a', '#f0dca8'),
  piece('satchel', 'back', 'satchel', 'Túi đeo chéo', '👜', '#7a5230', '#e0c080'),
  piece('war_banner', 'back', 'banner', 'Cờ hiệu', '🚩', '#a02a34', '#e8c050', { level: 30 }),
  piece('back_bow', 'back', 'bow', 'Nơ lớn sau lưng', '🎀', '#e06a8a', '#ffd8e4'),
  // jewelry
  piece('gold_necklace', 'jewel', 'necklace', 'Dây chuyền vàng', '📿', '#e8b840', '#d03048'),
  piece('earrings', 'jewel', 'earrings', 'Khuyên tai ngọc', '💎', '#e8c860', '#4ac0e0'),
  piece('pearls', 'jewel', 'pearls', 'Chuỗi ngọc trai', '⚪', '#fbf4f0', '#f0c8d0', { level: 10 }),
  // weapon skins and auras: only light and colour, the shape still tells what the weapon is
  piece('ember_edge', 'weapon', 'tint', 'Lưỡi than hồng', '🔥', '#e0582a', '#ffd070', { fx: 'fire', level: 20 }),
  piece('frost_edge', 'weapon', 'tint', 'Lưỡi sương giá', '❄️', '#7ac8f0', '#ffffff', { fx: 'ice', level: 20 }),
  piece('gilded', 'weapon', 'tint', 'Mạ vàng', '🏆', '#e8b83a', '#fff0b0', { level: 10 }),
  piece('void_edge', 'weapon', 'tint', 'Lưỡi hư không', '🌑', '#5a3a8a', '#c8a0ff', { fx: 'shadow', level: 50 }),
  piece('firefly', 'aura', 'aura', 'Đom đóm', '✨', '#d8f080', '#ffffff', { fx: 'nature', level: 10 }),
  piece('snowfall', 'aura', 'aura', 'Tuyết rơi', '❄️', '#d0ecff', '#ffffff', { fx: 'ice', level: 30 }),
  piece('stardust', 'aura', 'aura', 'Bụi sao', '⭐', '#ffe08a', '#ffffff', { fx: 'star', level: 50 }),
];
export const COSMETIC: Record<string, CosmeticDef> = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));

/** Slots a people cannot use at all: no feet. */
const NO_SLOT: Partial<Record<RaceId, CosSlot[]>> = { slime: ['feet'], lamia: ['feet'] };
export const cosSlotOpen = (race: RaceId, slot: CosSlot): boolean => !NO_SLOT[race]?.includes(slot);
/** What `race` shows for a cosmetic: itself, its stand-in, or null. */
export function cosFor(id: string | null | undefined, race: RaceId): CosmeticDef | null {
  for (let c = id ? COSMETIC[id] : undefined, n = 0; c && n < 4; n++) {
    if (!cosSlotOpen(race, c.slot)) return null;
    if (!c.races || c.races.includes(race)) return c;
    c = c.instead ? COSMETIC[c.instead] : undefined;
  }
  return null;
}
/** May it be put on now? A cosmetic with a stand-in is open to everybody. */
export const cosOpen = (c: CosmeticDef, level: number, race: RaceId): boolean => level >= (c.level ?? 1) && cosFor(c.id, race) !== null;

/** Worn gear that may be hidden; 'class' = the outfit of the class (the people's own clothes show instead). */
export const HIDEABLE = ['class', 'armor', 'head', 'cloak', 'offhand', 'bag'] as const;
export type Hideable = (typeof HIDEABLE)[number];
export const HIDEABLE_NAMES: Record<Hideable, string> = { class: 'Trang phục lớp', armor: 'Áo giáp', head: 'Mũ', cloak: 'Áo khoác', offhand: 'Khiên', bag: 'Túi đeo' };
export interface Wardrobe {
  wear: Partial<Record<CosSlot, string>>;
  hide: Hideable[];
  /** Everything of `wear` is put away for now (the gear shows). */
  off?: boolean;
}
export const newWardrobe = (): Wardrobe => ({ wear: {}, hide: [] });
/** A stored or sent wardrobe made safe: unknown ids, wrong slots and duplicates are dropped. */
export function sanitizeWardrobe(v: unknown): Wardrobe {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const w = newWardrobe();
  const wear = (o.wear && typeof o.wear === 'object' ? o.wear : {}) as Record<string, unknown>;
  for (const s of COS_SLOTS) {
    const id = wear[s];
    if (typeof id === 'string' && Object.hasOwn(COSMETIC, id) && COSMETIC[id]!.slot === s) w.wear[s] = id;
  }
  const hide = Array.isArray(o.hide) ? o.hide : [];
  w.hide = HIDEABLE.filter((h) => hide.includes(h));
  if (o.off === true) w.off = true;
  return w;
}
export const wardrobeEmpty = (w: Wardrobe): boolean => !w.off && !w.hide.length && !Object.keys(w.wear).length;

// ---------------------------------------------------------------- the whole appearance

/** Worn items as far as they can be seen. */
export interface AppearanceGear {
  armor?: ItemId | null;
  head?: ItemId | null;
  cloak?: ItemId | null;
  offhand?: ItemId | null;
  bag?: ItemId | null;
}
export interface Appearance {
  race: RaceId;
  look: Look;
  /** Clothes: a cosmetic outfit, else 'class', else the people's own. */
  outfit: OutfitArt | 'class';
  gear: AppearanceGear;
  /** Cosmetics that show, after race rules. */
  cos: Partial<Record<Exclude<CosSlot, 'outfit'>, CosmeticDef>>;
}
/** Gear + look + wardrobe → what is seen. A cosmetic takes the place of the gear piece at the same spot and never changes the gear itself. */
export function appearanceOf(look: Look, cls: ClassId | null | undefined, gear: AppearanceGear, w?: Wardrobe | null): Appearance {
  const race = look.race ?? 'human';
  const wear = w && !w.off ? w.wear : {};
  const hidden = (h: Hideable): boolean => !!w && w.hide.includes(h);
  const cos: Appearance['cos'] = {};
  for (const s of COS_SLOTS) {
    if (s === 'outfit') continue;
    const c = cosFor(wear[s], race);
    if (c) cos[s] = c;
  }
  const dress = cosFor(wear.outfit, race);
  return {
    race, look, cos,
    outfit: dress?.art ?? (cls && !hidden('class') ? 'class' : RACE_OUTFITS[race][look.body]),
    gear: {
      // a full costume covers the armor
      armor: dress || hidden('armor') ? null : (gear.armor ?? null),
      head: cos.head || hidden('head') ? null : (gear.head ?? null),
      cloak: cos.cloak || hidden('cloak') ? null : (gear.cloak ?? null),
      offhand: hidden('offhand') ? null : (gear.offhand ?? null),
      bag: cos.back || hidden('bag') ? null : (gear.bag ?? null),
    },
  };
}

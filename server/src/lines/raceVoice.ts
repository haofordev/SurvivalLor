/**
 * The voice of a non-human people (races rework, 2026-12-23): how they call themselves and the player, what they exclaim, their city {home}
 * and their god {god}. The player's gender is unknown here too: no anh / chị. Couples say mình / bạn like everybody (voice.ts address).
 */
import { FACTIONS, FACTION_ORDER, GODS, type FactionId, type GodId, type NpcAgeGroup, type RaceId } from '../../../shared/index';
import type { LineCtx } from '../npcLines';

export type FolkId = Exclude<RaceId, 'human'>;
export interface Terms { i: string; u: string }

interface Voice {
  /** Stranger or acquaintance / friend and closer / elder of the people (at any level). */
  first: Terms;
  friend: Terms;
  old: Terms;
  /** Replaces a term that only fits foreigners when the player is of the same people. */
  kin?: string;
  god: GodId;
  /** Said now and then before a shared line. */
  oh: string[];
}
const t = (i: string, u: string): Terms => ({ i, u });

export const VOICES: Record<FolkId, Voice> = {
  elf: { first: t('tôi', 'lữ khách'), friend: t('mình', 'bạn'), old: t('ta', 'bạn trẻ'), kin: 'bạn', god: 'sylvara', oh: ['Lá rơi còn chậm hơn.', 'Nghe gió này.', 'Theo nhịp của cây thì thế này.'] },
  fairy: { first: t('tớ', 'cậu'), friend: t('tớ', 'cậu'), old: t('bà tiên này', 'nụ non'), god: 'sylvara', oh: ['Phấn bay đầy mũi rồi!', 'Đừng thở mạnh nhé.', 'Suỵt, hoa đang nghe đấy.'] },
  dwarf: { first: t('ta', 'khách'), friend: t('ta', 'bạn hiền'), old: t('lão', 'nhóc'), god: 'durgrim', oh: ['Búa và đe!', 'Râu của {god} ơi!', 'Thề trên đá!'] },
  goblin: { first: t('tui', 'bồ'), friend: t('tui', 'bồ'), old: t('già này', 'bồ tèo'), god: 'nyxara', oh: ['Ối nấm ơi!', 'Nè nè!', 'Hàng thật giá thật nghen:'] },
  slime: { first: t('bọt này', 'bạn'), friend: t('mình', 'bạn'), old: t('giọt già này', 'giọt nhỏ'), god: 'thalor', oh: ['Blúp!', 'Long tong...', 'Ngân lên một tiếng đã.'] },
  dragonkin: { first: t('ta', 'ngươi'), friend: t('ta', 'chiến hữu'), old: t('ta', 'người trẻ'), god: 'vaelor', oh: ['Lửa chứng giám.', 'Hừ, khói vào mũi rồi.', 'Nghe cho rõ.'] },
  undead: { first: t('tôi', 'người sống'), friend: t('tôi', 'bạn'), old: t('ta', 'người còn ấm'), kin: 'bạn', god: 'morrigan', oh: ['Lạy bộ xương sườn này.', 'Chết thật. À, chết rồi.', 'Khụ, bụi đấy.'] },
  vampire: { first: t('tôi', 'quý khách'), friend: t('tôi', 'bạn quý'), old: t('ta', 'khách trẻ'), god: 'nyxara', oh: ['Xin thứ lỗi.', 'Thật thất lễ.', 'Nói nhỏ thôi nhé.'] },
  demon: { first: t('tôi', 'thân chủ'), friend: t('tôi', 'bạn vàng'), old: t('ta', 'thân chủ trẻ'), god: 'nyxara', oh: ['Theo khoản một:', 'Miễn phí, không cần ký.', 'Ghi vào biên bản:'] },
  lamia: { first: t('ta', 'khách hai chân'), friend: t('ta', 'bạn nhỏ'), old: t('ta', 'kẻ hai chân'), kin: 'bạn', god: 'ssethis', oh: ['Từ từ nào.', 'Đúng liều thì thế này.', 'Ấm lên một chút đã.'] },
  atlantean: { first: t('tôi', 'người bờ'), friend: t('tôi', 'bạn'), old: t('ta', 'con sóng nhỏ'), kin: 'bạn', god: 'thalor', oh: ['Theo dòng mà nói:', 'Nước lặng rồi, nghe này.', 'Thề trên thủy triều.'] },
  celestial: { first: t('chúng tôi', 'phàm nhân'), friend: t('tôi', 'bạn'), old: t('ta', 'người được cân'), kin: 'bạn', god: 'solara', oh: ['Đã ghi nhận.', 'Cân đã đứng yên.', 'Xin xác nhận:'] },
};
export const FOLK = Object.keys(VOICES) as FolkId[];

/** The people of the speaker, or null for humans (their dialogue never passes through the race tables). */
export function folkOf(c: LineCtx): FolkId | null {
  return c.race && c.race !== 'human' ? c.race : null;
}
/** The faction this NPC rules, or null. A ruler in love speaks like anybody in love. */
export function rulerOf(c: LineCtx): FactionId | null {
  return c.romance ? null : FACTION_ORDER.find((f) => FACTIONS[f].ruler === c.npc.name) ?? null;
}
export function folkTerms(c: LineCtx, folk: FolkId, age: NpcAgeGroup): Terms {
  const v = VOICES[folk];
  const own = age === 'old' ? v.old : c.level >= 2 ? v.friend : v.first;
  const i = folk === 'dwarf' && age === 'old' && c.persona.gender === 'f' ? 'già này' : own.i;
  return { i, u: v.kin && c.you === folk ? v.kin : own.u };
}
/** {home} and {god} of a people. */
export function folkNames(race: RaceId): { home: string; god: string } {
  // fairies have no country of their own: they live among the elves
  const f = FACTION_ORDER.find((x) => FACTIONS[x].race === (race === 'fairy' ? 'elf' : race))!;
  return { home: FACTIONS[f].capital, god: GODS[race === 'human' ? 'solara' : VOICES[race].god].name };
}

/**
 * Names of the NPCs of a map (rework phase 7, 2026-12-22). Everybody gets a given name nobody else on the map has, behind
 * an honorific that tells gender and age group (shared/npcSocial.ts npcPersona reads them back):
 *   Anh / Chị = young adult, Chú / Bác / Cô = middle-aged, Ông / Bà = old.
 * Ages follow AGE_PLAN per profession (every profession but the elder and the radio has young adults; only elders are old);
 * inside one profession men and women take turns, so any with two people has both.
 */
import type { NpcAgeGroup, NpcRole } from '../../shared/index';

const POOLS: Record<'m' | 'f', Record<'elder' | 'young', string[]>> = {
  f: {
    // Middle-aged and old.
    elder: [
      'Lan', 'Hạnh', 'Năm', 'Út', 'Thơm', 'Thắm', 'Loan', 'Mận', 'Lựu', 'Sen', 'Cúc', 'Huệ', 'Nhài', 'Nguyệt', 'Hiền', 'Thảo',
      'Nga', 'Nhàn', 'Thoa', 'Duyên', 'Tuyết', 'Phượng', 'Liên', 'Bích', 'Hồng', 'Nhung', 'Vân', 'Thủy', 'Tám', 'Gấm', 'Lụa', 'Chanh',
      'Bưởi', 'Tươi', 'Xoan', 'Đào', 'Mơ', 'Lành', 'Dịu', 'Thìn', 'Hợi', 'Miên', 'Thuần', 'Ngân', 'Oanh', 'Hường', 'Khuyên', 'Lài',
    ],
    young: [
      'Mai', 'Linh', 'Vy', 'Thu', 'Hoa', 'Ngọc', 'Xuân', 'Diệp', 'Trinh', 'Yến', 'Quyên', 'Hà', 'Trang', 'Chi', 'My', 'Nhi',
      'Thư', 'Trâm', 'Quỳnh', 'Phương', 'Hân', 'Uyên', 'Giang', 'Như', 'Trúc', 'Hằng', 'Châu', 'Khánh', 'Ly', 'Ánh', 'Diễm', 'Băng',
      'Thùy', 'Vi', 'Thi', 'Hạ', 'Kiều', 'Hương', 'Tiên', 'Dung', 'Nhã', 'Tú', 'Lam', 'Kim', 'San', 'Đan', 'Mây', 'Thanh',
    ],
  },
  m: {
    elder: [
      'Tư', 'Sáu', 'Ba', 'Bảy', 'Hùng', 'Tâm', 'Lực', 'Phát', 'Lâm', 'Quý', 'Kha', 'Nghĩa', 'Hai', 'Chín', 'Mười', 'Đực',
      'Thành', 'Lợi', 'Phúc', 'Thọ', 'Khang', 'Hòa', 'Tín', 'Nhân', 'Trọng', 'Hậu', 'Vinh', 'Đức', 'Tài', 'Thịnh', 'Cần', 'Kiệm',
      'Thạch', 'Mẫn', 'Bách', 'Tùng', 'Giáp', 'Dần', 'Ngọ', 'Thân', 'Định', 'Chiến', 'Thiện', 'Tấn', 'Cảnh', 'Hiển', 'Luận', 'Đoàn',
    ],
    young: [
      'Minh', 'Tuấn', 'Khoa', 'Dũng', 'Toàn', 'Lộc', 'Phong', 'Cường', 'Sơn', 'Hải', 'Long', 'Vũ', 'Thắng', 'Đạt', 'Bình', 'Trung',
      'Huy', 'Quân', 'Duy', 'Nam', 'Bảo', 'Khôi', 'Tiến', 'Kiên', 'Hiếu', 'Thái', 'Việt', 'Đăng', 'Hoàng', 'Quang', 'Trí', 'Nguyên',
      'Phú', 'Khải', 'An', 'Triết', 'Hưng', 'Vương', 'Tân', 'Danh', 'Luân', 'Thuận', 'Lĩnh', 'Đông', 'Tùy', 'Hào', 'Kỳ', 'Sang',
    ],
  },
};

// Only village elders are old: the players' portrait pictures of every other profession show people of about 22 to 50.
// Odd lengths, so that men and women alternate within an age group too.
const MOSTLY_YOUNG: NpcAgeGroup[] = ['young', 'young', 'middle'];
const MOSTLY_MIDDLE: NpcAgeGroup[] = ['middle', 'young', 'middle'];
const AGE_PLAN: Record<NpcRole, NpcAgeGroup[]> = {
  elder: ['old'], radio: ['middle'], guard: ['young', 'young', 'middle', 'young', 'young'],
  trader: MOSTLY_MIDDLE, quest: MOSTLY_MIDDLE, medic: MOSTLY_YOUNG, smith: MOSTLY_MIDDLE, scout: MOSTLY_YOUNG,
  hunter: MOSTLY_YOUNG, farmer: MOSTLY_MIDDLE, engineer: MOSTLY_MIDDLE, innkeeper: MOSTLY_MIDDLE,
  carpenter: MOSTLY_YOUNG, alchemist: MOSTLY_YOUNG, cook: MOSTLY_YOUNG, instructor: MOSTLY_YOUNG, explorer: MOSTLY_YOUNG, captain: MOSTLY_YOUNG,
  enchanter: MOSTLY_YOUNG, summoner: MOSTLY_YOUNG,
};

/** Age group of the n-th person of a profession. */
export const agesOf = (role: NpcRole, nth: number): NpcAgeGroup => AGE_PLAN[role][nth % AGE_PLAN[role].length]!;

function shuffled(list: string[], rng: () => number): string[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** One unique name per entry of `roles` (deterministic from the stream). */
export function npcNames(roles: NpcRole[], rng: () => number): string[] {
  const left = {
    f: { elder: shuffled(POOLS.f.elder, rng), young: shuffled(POOLS.f.young, rng) },
    m: { elder: shuffled(POOLS.m.elder, rng), young: shuffled(POOLS.m.young, rng) },
  };
  const all = { f: [...left.f.young, ...left.f.elder], m: [...left.m.young, ...left.m.elder] };
  let extra = 0;
  const given = (g: 'm' | 'f', pool: 'elder' | 'young'): string => {
    const one = left[g][pool].pop() ?? left[g][pool === 'elder' ? 'young' : 'elder'].pop();
    if (one) return one;
    // Far more people than names: two-part names, still never the same twice.
    const n = all[g].length;
    const k = extra++;
    return `${all[g][k % n]} ${all[g][(k + 1 + Math.floor(k / n)) % n]}`;
  };
  const seen = new Map<string, number>();
  const flip = rng() < 0.5 ? 1 : 0;
  const next = (key: string): number => {
    const k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    return k;
  };
  const order = [...new Set(roles)];
  return roles.map((role) => {
    const plan = AGE_PLAN[role];
    const turn = next(role);
    const age = plan[turn % plan.length]!;
    const f = (turn + order.indexOf(role) + flip) % 2 === 0;
    if (age === 'young') return `${f ? 'Chị' : 'Anh'} ${given(f ? 'f' : 'm', 'young')}`;
    if (age === 'old') return `${f ? 'Bà' : 'Ông'} ${given(f ? 'f' : 'm', 'elder')}`;
    return `${f ? 'Cô' : turn % 4 < 2 ? 'Chú' : 'Bác'} ${given(f ? 'f' : 'm', 'elder')}`;
  });
}

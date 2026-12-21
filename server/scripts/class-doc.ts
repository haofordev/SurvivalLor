/** Writes docs/CLASSES.md from shared/class/*.ts. Run after changing class data: npm run class-doc -w server */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../../shared/index';

const LINES: S.LineId[] = ['warrior', 'archer', 'mage', 'healer', 'summoner'];
const out: string[] = ['# Cây lớp nhân vật', '', 'File này do `npm run class-doc -w server` viết ra từ `shared/class/*.ts`. Đừng sửa tay. Luật chung ở `GAME_RULES.md` mục 24.', ''];
const cls = (id: string) => S.CLASSES[id];
const label = (id: string) => `${cls(id).icon} ${cls(id).name}`;
const skills = (id: string) => cls(id).skills.map((s) => `${S.SKILLS[s].icon} ${S.SKILLS[s].name} ${S.SKILLS[s].tier}${S.SKILLS[s].kind === 'ultimate' ? ' ★' : ''}`).join(', ');
const row = (id: string) => `| ${label(id)} | ${cls(id).from.length > 6 ? 'nhiều lớp' : cls(id).from.map((f) => cls(f).name).join(', ')} | ${cls(id).passive.desc} | ${skills(id)} |`;

out.push('★ là tuyệt kỹ. Chữ cái sau tên kỹ năng là bậc.', '');
for (const line of LINES) {
  const base = S.BASIC_CLASSES.find((c) => cls(c).line === line)!;
  const own = S.CLASS_IDS.filter((c) => cls(c).line === line && !cls(c).rare);
  out.push(`## ${label(base)}`, '', `${cls(base).role}. ${cls(base).passive.desc}`, '', `Kỹ năng: ${skills(base)}.`, '');
  out.push('### Cơ chế của nhánh cấp 15', '', '| Lớp | Vai trò | Cơ chế |', '|---|---|---|');
  for (const c of own) if (cls(c).stage === 2) out.push(`| ${label(c)} | ${cls(c).role} | ${cls(c).resource!.icon} **${cls(c).resource!.name}**: ${cls(c).resource!.desc} |`);
  for (const stage of [2, 3, 4] as const) {
    const list = own.filter((c) => cls(c).stage === stage);
    if (!list.length) continue;
    out.push('', `### Lớp cấp ${S.STAGE_LEVEL[stage]}`, '', '| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |', '|---|---|---|---|', ...list.map(row));
  }
  out.push('', '### Danh hiệu', '', '| Cấp | Danh hiệu | Tác dụng |', '|---|---|---|');
  for (const a of S.ASCENSIONS) if (a.line === line && !(line === 'summoner' && a.stage === 4)) out.push(`| ${S.STAGE_LEVEL[a.stage]} | ${a.title} | ${a.desc} |`);
  if (line === 'summoner') {
    out.push('', 'Ở cấp 50 triệu hồi sư lên lớp mới ở bảng trên. Người lên Kẻ gác đêm thì chọn danh hiệu cấp 50:', '', '| Danh hiệu | Tác dụng |', '|---|---|');
    for (const a of S.ASCENSIONS) if (a.line === line && a.stage === 4) out.push(`| ${a.title} | ${a.desc} |`);
  }
  out.push('');
}
out.push('## Nhánh hiếm', '', '| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới | Điều kiện riêng |', '|---|---|---|---|---|');
for (const c of S.CLASS_IDS.filter((x) => cls(x).rare)) {
  const n = S.classNeeds(c);
  const extra = [n.trial ? S.TRIAL_TEXT[n.trial.kind].text(n.trial.n) : '', ...Object.entries(n.feat ?? {}).map(([f, v]) => `${S.FEAT_NAMES[f as S.FeatId]}: ${v}`)].filter(Boolean).join('; ');
  out.push(`${row(c)} Cấp ${n.level}. ${extra} |`);
}
writeFileSync(fileURLToPath(new URL('../../docs/CLASSES.md', import.meta.url)), out.join('\n') + '\n');
console.log(`docs/CLASSES.md: ${S.CLASS_IDS.length} classes`);

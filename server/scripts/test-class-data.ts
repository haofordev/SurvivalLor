// npm run test-class-data -w server: the class tree is complete, connected and consistent. No server needed.
import { checkClassData } from '../../shared/class/check';
import { ASCENSION, ASCENSIONS, BASIC_CLASSES, CLASSES, CLASS_FILES, CLASS_IDS, MINIONS, NEXT_CLASSES, SKILLS, SKILL_IDS, classNeeds, nextChoices, pathStage, pathValid, type LineId } from '../../shared/class/index';
import { ITEMS } from '../../shared/data';

let pass = 0;
const bad: string[] = [];
function ok(name: string, cond: boolean, info = ''): void {
  cond ? pass++ : bad.push(`${name} ${info}`);
}
const problems = checkClassData(CLASS_FILES, ASCENSIONS);
ok('data', problems.length === 0, `\n  ${problems.join('\n  ')}`);

// numbers written in Vietnamese texts are checked by eye; here only the shape of the tree
ok('five basic classes', BASIC_CLASSES.length === 5, String(BASIC_CLASSES));
for (const id of CLASS_IDS) {
  const c = CLASSES[id];
  const next = NEXT_CLASSES[id].filter((n) => !CLASSES[n].rare);
  if (c.stage === 1) ok(`${id} has 3+ specializations`, next.length >= 3, String(next.length));
  if (c.stage === 2) ok(`${id} has 2+ advanced classes`, next.length >= 2, String(next));
  if (c.stage > 1) {
    const n = classNeeds(id);
    ok(`${id} has a class quest`, !!n.trial || !!n.feat);
    for (const m of [n.scroll, ...Object.keys(n.materials ?? {})]) if (m && !m.startsWith('evo_')) ok(`${id} needs a real item`, m in ITEMS, m);
  }
  for (const i of c.starter ?? []) ok(`${id} starter`, i in ITEMS, i);
}
// a walk down every path ends at level 100 with a choice at every step
let paths = 0;
const walk = (path: string[], asc: string[]): void => {
  ok('path', pathValid(path), path.join('>'));
  const c = nextChoices(path, asc);
  const s = pathStage(path, asc);
  if (s === 6) return void paths++;
  ok('choice', c.length >= 2, `${path.join('>')} + ${asc.join()}: ${c.length} at stage ${s}`);
  // the ascension part is the same for every class of a line: follow only the first two
  for (const x of c.filter((y) => y.kind === 'class')) walk([...path, x.id], asc);
  for (const x of c.filter((y) => y.kind === 'ascension').slice(0, 1)) walk(path, [...asc, x.id]);
};
walk([], []);
for (const line of ['warrior', 'archer', 'mage', 'healer', 'summoner'] as LineId[]) for (const st of [5, 6]) ok(`${line} ascensions ${st}`, ASCENSIONS.filter((a) => a.line === line && a.stage === st).length === 3);
ok('ascension ids unique', Object.keys(ASCENSION).length === ASCENSIONS.length);
// a summoner starts with a summon
ok('summoner summons at level 5', CLASSES.summoner.starts.some((s) => !!SKILLS[s].summon));
for (const m of Object.keys(MINIONS)) ok(`${m} is summoned by a skill`, SKILL_IDS.some((s) => SKILLS[s].summon?.unit === m));
console.log(`${CLASS_IDS.length} classes, ${SKILL_IDS.length} skills, ${Object.keys(MINIONS).length} minions, ${ASCENSIONS.length} ascensions, ${paths} full paths`);
console.log(bad.length ? `FAIL ${bad.length}\n${bad.slice(0, 60).join('\n')}` : `PASS ${pass}`);
process.exit(bad.length ? 1 : 0);

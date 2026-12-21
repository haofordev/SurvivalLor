// npx tsx shared/class/check-one.ts warrior archer …   checks single line files while they are written
import { checkClassData, type ClassData } from './check';
declare const process: { argv: string[]; exit(code: number): never };
const parts: ClassData[] = [];
for (const f of process.argv.slice(2)) parts.push(((await import(`./${f}.ts`)) as { default: ClassData }).default);
const bad = checkClassData(parts, [], false);
console.log(bad.length ? bad.join('\n') : `ok: ${parts.reduce((n, p) => n + p.classes.length, 0)} classes, ${parts.reduce((n, p) => n + p.skills.length, 0)} skills`);
process.exit(bad.length ? 1 : 0);

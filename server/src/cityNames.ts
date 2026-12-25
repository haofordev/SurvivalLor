/**
 * Names of the people of the civilizations (cities.ts, 2026-12-23). Built from syllables, so every people sounds like itself and there
 * are always enough; nobody in the world shares a name with somebody else (`used`). No Vietnamese honorific: gender and age are fields.
 */
import type { RaceId } from '../../shared/index';

type Parts = [string, string];
/** Starts and ends per race: [women, men]. */
const PARTS: Record<RaceId, [Parts, Parts]> = {
  human: [
    ['Ro Ade Mar Isa Cla Bea Hel Lin Vio Kat', 'lyn line ria belle'],
    ['Ed Ro Al Wil Gar Ber Os Har Thom Leo', 'win bert ric mund'],
  ],
  elf: [
    ['Ael Cel Fae Il Lir Mir Nae Syl Thal Ela', 'ara wen iel ithia ora'],
    ['Aer Cael Fen Ith Lor Nal Riv Syl Thal El', 'ion dir andil orin as'],
  ],
  dwarf: [
    ['Bru Dag Gret Hil Ing Kat Mar Sig Thor Run', 'da hild na rika'],
    ['Bal Dur Gim Thra Kaz Mor Nor Thor Bru Dag', 'in grim dok rik'],
  ],
  fairy: [
    ['Pip Lil Fay Wis Tin Pel Bri Mir Nix Flo', 'elle abel ina ette'],
    ['Pip Rob Fay Wis Tam Per Bri Puck Nix Flor', 'in ello ian et'],
  ],
  goblin: [
    ['Zi Nik Pip Tik Mig Vix Riz Kik Snee Fiz', 'ka zi la xa'],
    ['Gru Zog Nak Skri Bog Riz Krag Tok Snik Grik', 'k bo zit nak'],
  ],
  slime: [
    ['Aqu Lum Mel Nim Opa Per Rill Sel Dew Il', 'ia elle ora ine'],
    ['Aqu Lum Mor Nim Ond Per Rill Gel Dew Il', 'io us en or'],
  ],
  dragonkin: [
    ['Ash Dra Kae Ryu Sae Vel Zar Ign Tia Syr', 'ra na this xia'],
    ['Ash Dra Kael Rag Sar Vor Zar Ign Tyr Kor', 'ax os oth gar'],
  ],
  undead: [
    ['Mor Eul Ves Nyx Lys Ora Sel Cor Ist Hes', 'a ine ella eth'],
    ['Mor Eul Vesp Cas Lor Ost Sel Cor Ist Hect', 'us en ian eric'],
  ],
  vampire: [
    ['Car Val Sera Ili Lor Mirc Ros Eli Vio Ana', 'mina ette lia sca'],
    ['Lu Vlad Casi Drac Ale Mirc Rad Lor Vic Stef', 'cien mir an ov'],
  ],
  demon: [
    ['Lil Nah Bel Mor Vex Zep Rav Suc Aza Per', 'ith ara issa ova'],
    ['Az Bel Mal Mor Vex Zep Rav Bal Dam Asm', 'ael ith oth iar'],
  ],
  lamia: [
    ['Seth Nag Isha Vas Kali Sarr Zes Mehr Ness Aph', 'ira ini essa ara'],
    ['Seth Nag Ishk Vas Kal Sarr Zes Mehr Ness Aph', 'ar esh ik uun'],
  ],
  atlantean: [
    ['Thal Ner Cor Mar Gal Ondi Dor Pel Aeg Naia', 'issa ea ira ynne'],
    ['Thal Ner Cor Mar Gal Tri Dor Pel Aeg Ond', 'eus os ion an'],
  ],
  celestial: [
    ['Ser Aur Cel Eli Lum Ori Sol Uri Vir Haz', 'aphine iel essa oria'],
    ['Ser Aur Cass Eli Lum Ori Sol Uri Rem Haz', 'iel ion aph ius'],
  ],
};

export function givenName(race: RaceId, g: 'm' | 'f', used: Set<string>, rng: () => number): string {
  const [starts, ends] = PARTS[race][g === 'f' ? 0 : 1].map((s) => s.split(' ')) as [string[], string[]];
  const from = Math.floor(rng() * starts.length * ends.length);
  // Every pair once, in an order that changes start and end each time (7 shares no factor with 40 or 50).
  for (let n = 0; n < 1000; n++) {
    const all = starts.length * ends.length;
    const k = (from + n * 7) % all;
    const a = starts[k % starts.length]!;
    const b = ends[Math.floor(k / starts.length)]!;
    const joint = a.length + b.length > 4 && (a.at(-1) === b[0] || (/[aeiou]$/.test(a) && /^[aeiou]/.test(b))) ? a.slice(0, -1) + b : a + b;
    const name = n < all ? joint : `${joint} ${starts[(k + n) % starts.length]}${ends[n % ends.length]}`;
    if (used.has(name)) continue;
    used.add(name);
    return name;
  }
  throw new Error(`no names left for ${race}`);
}

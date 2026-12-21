/** What a character knows about the next steps of the class tree (shared/awakening.ts), for awaken.ts and trial.ts. */
import { ASCENSION, CLASSES, countItem, type EvolutionView, type EvolveChoice } from '../../shared/index';
import type { Player } from './players';

/** What shared evolutionStatus needs to know about `p`. */
export function evolutionViewOf(p: Player): EvolutionView {
  return { line: p.line, asc: p.asc, level: p.level, rank: p.rank, mastery: p.mastery.level, feats: p.feats, trial: p.trial, count: (item) => countItem(p.inv, item) };
}

/** "⚔️ Kiếm sĩ" / "👑 Chiến Thần". */
export function choiceLabel(c: EvolveChoice): string {
  return c.kind === 'class' ? `${CLASSES[c.id].icon} ${CLASSES[c.id].name}` : `${ASCENSION[c.id].icon} ${ASCENSION[c.id].title}`;
}

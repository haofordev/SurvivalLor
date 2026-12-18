/**
 * Lore notes (atlas 2026-12-18, shared/atlas.ts "LORE NOTES", shared/lore.ts; agent N).
 * - Notes lie at atlas.notes spots for good: reading never removes them and everyone can read every note.
 * - Open-world snapshots carry the notes within NOTE_SEE_RANGE (snap.notes).
 * - C2S noteRead within INTERACT_RANGE (+ READ_SLACK): S2C lore { id: LORE key, title, text }. The first read of a
 *   LORE key adds it to Player.lore (saved, SelfState.lore) and gives NOTE_XP; every read counts for read_note quests.
 */
import { INTERACT_RANGE, LORE, NOTE_SEE_RANGE, type NoteState } from '../../shared/index';
import type { NoteSite } from './atlasTypes';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import { giveXpWithFx } from './xp';

export const NOTE_XP = 15;
const READ_SLACK = 0.5;

export class NoteSystem {
  constructor(private readonly game: Game) {}

  private sites(): NoteSite[] {
    return atlasOf(this.game)?.notes ?? [];
  }

  site(id: string): NoteSite | undefined {
    return this.sites().find((n) => n.id === id);
  }

  /** Notes within NOTE_SEE_RANGE of p (open world only). */
  visibleTo(p: Player): NoteState[] {
    if (p.dungeon) return [];
    const out: NoteState[] = [];
    for (const n of this.sites()) {
      if (Math.abs(n.x + 0.5 - p.x) > NOTE_SEE_RANGE || Math.abs(n.y + 0.5 - p.y) > NOTE_SEE_RANGE) continue;
      if (Math.hypot(n.x + 0.5 - p.x, n.y + 0.5 - p.y) <= NOTE_SEE_RANGE) out.push({ id: n.id, x: n.x, y: n.y, lore: n.lore });
    }
    return out;
  }

  handleRead(s: Session, p: Player, m: Record<string, unknown>): void {
    const n = typeof m.id === 'string' ? this.site(m.id) : undefined;
    if (!n || p.dead || p.dungeon) return;
    if (Math.hypot(n.x + 0.5 - p.x, n.y + 0.5 - p.y) > INTERACT_RANGE + READ_SLACK) {
      this.game.toast(s, 'Lại gần hơn để đọc', 'error');
      return;
    }
    const def = LORE[n.lore];
    if (!def) return;
    this.game.send(s, { t: 'lore', id: n.lore, title: def.title, text: def.text });
    if (!p.lore.includes(n.lore)) {
      p.lore.push(n.lore);
      log(`${p.name} read the note "${n.lore}" (${p.lore.length}/${Object.keys(LORE).length})`);
      giveXpWithFx(this.game, p, NOTE_XP);
    }
    this.game.quests.onNoteRead(p, n.id);
  }
}

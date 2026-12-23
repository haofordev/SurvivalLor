/**
 * What a kill pays (rework phase 8, rules in shared/party.ts): the killer and the party members together with them. Used by the open
 * world and rooms (combat.ts) and by dungeon and lair floors (dungeons.ts). Alone, a kill pays exactly what it always did.
 *
 * - XP and class mastery: partyXpShare(n) of what the monster is worth at each member's own level. Kill quests and the story count for
 *   everyone together. Skill scrolls, class trials and feats stay with the killer.
 * - Drops go to one player (party.ts lootOrder); in 'turns' mode what does not fit goes on to the next member. Only what nobody has
 *   room for is lost, with the toast that solo players get.
 */
import { ITEMS, partyXpShare, type Slot } from '../../shared/index';
import type { Game } from './game';
import type { Monster } from './monsters';
import type { Player } from './players';
import { addSlot, putSlot, round2 } from './util';
import { giveXp, giveXpWithFx } from './xp';
import { killXp } from './worldLevel';
import { giveMastery } from './mastery';

/** One drop; `named` = its text says the item's name. */
export interface Loot {
  slot: Slot;
  named?: boolean;
}

export class KillPay {
  /** The killer first, then the members together at the monster. */
  readonly team: Player[];
  private readonly parts = new Map<Player, string[]>();
  private overflow = false;
  private order: Player[] | null = null;

  constructor(
    private readonly game: Game,
    private readonly m: Monster,
    killer: Player,
  ) {
    this.team = game.party.together(killer, m.zone, m.x, m.y);
  }

  /** Who the next drops are rolled for (their level, class and talents). */
  get looter(): Player {
    return (this.order ??= this.game.party.lootOrder(this.team, this.m.id))[0]!;
  }

  private text(p: Player, t: string): void {
    const list = this.parts.get(p) ?? [];
    list.push(t);
    this.parts.set(p, list);
  }

  private share(n: number): number {
    return this.team.length < 2 || n <= 0 ? n : Math.max(1, Math.round(n * partyXpShare(this.team.length)));
  }

  /** XP of every member for `base` of the monster's kind XP, shown but not given yet. */
  xp(base: number, note = ''): () => void {
    const list = this.team.map((p) => ({ p, n: this.share(killXp(this.m, p.level, base)) }));
    for (const { p, n } of list) if (n > 0) this.text(p, `· +${n} XP${note}`);
    return () => {
      for (const { p, n } of list) if (n > 0) giveXp(this.game, p, n);
    };
  }

  /** Towers: XP shown at each player instead of at the monster. */
  xpAtPlayers(base: number): void {
    for (const p of this.team) giveXpWithFx(this.game, p, this.share(killXp(this.m, p.level, base)));
  }

  mastery(base: number): void {
    for (const p of this.team) giveMastery(this.game, p, base * partyXpShare(this.team.length));
  }

  drop(list: Loot[]): void {
    const order = (this.order ??= this.game.party.lootOrder(this.team, this.m.id));
    for (const { slot, named } of list) {
      let left = slot.qty;
      for (const p of order) {
        if (left <= 0) break;
        const got = ITEMS[slot.item].maxStack === 1 ? (putSlot(p.inv, { ...slot }) ? left : 0) : left - addSlot(p.inv, { ...slot, qty: left });
        if (got > 0) this.text(p, `+${got} ${ITEMS[slot.item].icon}${named ? ` ${ITEMS[slot.item].name}` : ''}`);
        left -= got;
      }
      if (left > 0) this.overflow = true;
    }
  }

  /** The texts at the monster, and the full-bag toast. */
  show(dy = 0): void {
    for (const [p, parts] of this.parts) {
      const s = this.game.sessionOf(p.key);
      if (s && parts.length) this.game.send(s, { t: 'fx', kind: 'text', x: round2(this.m.x), y: round2(this.m.y - dy), text: parts.join(' ') });
    }
    const s = this.overflow ? this.game.sessionOf(this.looter.key) : undefined;
    if (s) this.game.toast(s, 'Túi đồ đã đầy', 'error');
    this.parts.clear();
    this.overflow = false;
  }

  story(): void {
    for (const p of this.team) this.game.story.onKill(p);
  }
}

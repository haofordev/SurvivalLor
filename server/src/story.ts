/**
 * Story goals (kịch bản sinh tồn): one goal at a time, in the order of the shared STORY list.
 * Completing a goal pays its reward (XP + coins) and starts the next one; goals that are
 * already met when they start complete at once.
 */
import { STORY, addItem, countItem, type ItemId, type StoryGoal } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import type { Player } from './players';
import { giveXp } from './xp';

type StoryEvent =
  | { kind: 'craft'; item: ItemId }
  | { kind: 'repair' | 'reinforce' | 'treasure' | 'trade' | 'night' | 'bloodMoon' | 'boss' };

export class StorySystem {
  constructor(private readonly game: Game) {}

  current(p: Player): StoryGoal | undefined {
    return STORY[p.goal];
  }

  /** SelfState.goalProgress: count held for 'have', kills so far for 'kill', else 0. */
  progress(p: Player): number {
    const c = STORY[p.goal]?.check;
    if (!c) return 0;
    if (c.kind === 'have') return Math.min(countItem(p.inv, c.item), c.qty);
    if (c.kind === 'kill') return Math.min(p.goalKills, c.qty);
    return 0;
  }

  /** Re-checks state goals ('have', 'houseLevel'); called periodically and after relevant actions. */
  check(p: Player): void {
    this.advance(p, null);
  }

  onCraft(p: Player, item: ItemId): void {
    this.advance(p, { kind: 'craft', item });
  }

  onRepair(p: Player): void {
    this.advance(p, { kind: 'repair' });
  }

  onReinforce(p: Player): void {
    this.advance(p, { kind: 'reinforce' });
  }

  onTreasure(p: Player): void {
    this.advance(p, { kind: 'treasure' });
  }

  /** Bought a listing, or one of the player's listings was bought. */
  onTrade(p: Player): void {
    this.advance(p, { kind: 'trade' });
  }

  onBossShare(p: Player): void {
    this.advance(p, { kind: 'boss' });
  }

  onKill(p: Player): void {
    if (STORY[p.goal]?.check.kind !== 'kill') return;
    p.goalKills++;
    this.advance(p, null);
  }

  /** Dawn: players alive in the world survived the night (and the Blood Moon, if it was one). */
  onDawn(wasBloodMoon: boolean): void {
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || p.dead) continue;
      this.advance(p, { kind: 'night' });
      if (wasBloodMoon) this.advance(p, { kind: 'bloodMoon' });
    }
  }

  private met(p: Player, g: StoryGoal, ev: StoryEvent | null, starting: boolean): boolean {
    const c = g.check;
    switch (c.kind) {
      case 'have':
        return countItem(p.inv, c.item) >= c.qty;
      case 'houseLevel':
        return (this.game.world.coreOf(p.key)?.level ?? 0) >= c.level;
      case 'kill':
        return p.goalKills >= c.qty;
      case 'craft':
        return (ev?.kind === 'craft' && ev.item === c.item) || (starting && countItem(p.inv, c.item) > 0);
      default:
        return ev?.kind === c.kind;
    }
  }

  /** Completes the current goal while it is met; an event counts for one goal only. */
  private advance(p: Player, ev: StoryEvent | null): void {
    let starting = false;
    for (let guard = 0; guard <= STORY.length; guard++) {
      const g = STORY[p.goal];
      if (!g || !this.met(p, g, ev, starting)) return;
      this.complete(p, g);
      ev = null;
      starting = true;
    }
  }

  private complete(p: Player, g: StoryGoal): void {
    const game = this.game;
    p.goal++;
    p.goalKills = 0;
    const coin = g.reward.coin ?? 0;
    const lost = coin > 0 ? addItem(p.inv, 'coin', coin) : 0;
    const s = game.sessionOf(p.key);
    if (s) {
      game.toast(s, `🎯 Hoàn thành: ${g.title} (+${g.reward.xp} XP${coin ? `, +${coin} 🪙` : ''})`);
      if (lost) game.toast(s, 'Túi đồ đã đầy, một phần xu thưởng bị mất', 'error');
    }
    log(`${p.name} completed story goal "${g.id}" (${p.goal}/${STORY.length})`);
    giveXp(game, p, g.reward.xp);
  }
}

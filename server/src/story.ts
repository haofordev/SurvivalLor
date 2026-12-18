/**
 * Story goals (kịch bản sinh tồn): one goal at a time, in the order of the shared STORY list.
 * Completing a goal pays its reward (XP + coins) and starts the next one; goals that are
 * already met when they start complete at once.
 */
import { BLUEPRINTS, ITEMS, STORY, addItem, countItem, ownsItem, type ItemId, type StoryGoal } from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import type { Player } from './players';
import { learnBlueprint, unlockJournal } from './survival';
import { giveXp } from './xp';

type StoryEvent =
  | { kind: 'craft'; item: ItemId }
  | { kind: 'repair' | 'reinforce' | 'treasure' | 'trade' | 'night' | 'bloodMoon' | 'boss' | 'sleep' | 'harvest' };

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

  /** Slept (woken after a while or rested; survival.ts wake). */
  onSleep(p: Player): void {
    this.advance(p, { kind: 'sleep' });
  }

  /** Harvested a farm plot (structures.ts). */
  onHarvest(p: Player): void {
    this.advance(p, { kind: 'harvest' });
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

  /** Bought a listing, one of the player's listings was bought, or finished a direct trade (both sides). */
  onTrade(p: Player): void {
    this.advance(p, { kind: 'trade' });
  }

  /** Claimed the class scroll (C2S pathScroll). */
  onPath(p: Player): void {
    this.advance(p, null);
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

  private met(p: Player, g: StoryGoal, ev: StoryEvent | null): boolean {
    const c = g.check;
    switch (c.kind) {
      case 'have':
        return countItem(p.inv, c.item) >= c.qty;
      case 'houseLevel':
        return (this.game.world.coreOf(p.key)?.level ?? 0) >= c.level;
      case 'kill':
        return p.goalKills >= c.qty;
      case 'path':
        return p.pathClaimed;
      case 'place':
        // Owning a placed structure of that type counts (built earlier too).
        for (const b of this.game.world.byType(c.building)) if (b.ownerKey === p.key) return true;
        return false;
      case 'craft':
        // Owning one counts at any check: tools are crafted only while you own none (craftOnce), so a player
        // whose bow sits in the house storage could otherwise never finish the goal.
        if ((ev?.kind === 'craft' && ev.item === c.item) || ownsItem(p.inv, this.game.storedTools(p.key), c.item)) return true;
        // RPG overhaul 2026-12-18: the "Cung tên" goal (a weapon that shoots over the fence) also accepts the druid staff.
        return c.item === 'bow' && ownsItem(p.inv, this.game.storedTools(p.key), 'wood_staff');
      default:
        return ev?.kind === c.kind;
    }
  }

  /** Completes the current goal while it is met; an event counts for one goal only. */
  private advance(p: Player, ev: StoryEvent | null): void {
    for (let guard = 0; guard <= STORY.length; guard++) {
      const g = STORY[p.goal];
      if (!g) return;
      // The journal page of the goal in progress (shown once, when it starts or on the next check of an old save).
      if (g.journal) unlockJournal(this.game, p, g.id, g.journal, `📖 Nhật ký: ${g.title}`);
      if (!this.met(p, g, ev)) return;
      this.complete(p, g);
      ev = null;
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
    // Survival 2026-12-18: item and blueprint rewards.
    let itemsLost = false;
    for (const [item, qty] of Object.entries(g.reward.items ?? {}) as [ItemId, number][]) {
      const left = addItem(p.inv, item, qty);
      if (left > 0) itemsLost = true;
      if (s && left < qty) game.toast(s, `🎁 +${qty - left} ${ITEMS[item].icon} ${ITEMS[item].name}`);
    }
    if (s && itemsLost) game.toast(s, 'Túi đồ đã đầy, một phần quà nhiệm vụ bị mất', 'error');
    for (const id of g.reward.blueprints ?? []) {
      if (learnBlueprint(p, id) && s) game.toast(s, `📘 Đã học: ${BLUEPRINTS[id].name}. ${BLUEPRINTS[id].desc}`);
    }
    log(`${p.name} completed story goal "${g.id}" (${p.goal}/${STORY.length})`);
    giveXp(game, p, g.reward.xp);
  }
}

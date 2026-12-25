/**
 * Gathering (C2S gather { id }), apart from combat since 2026-12-23 (shared/action.ts): one action on a node in reach with the best working
 * tool of the bag (gatherTool; nothing has to be held). It never touches monsters, attacks never touch nodes. The node loses hp at once;
 * the character is then busy for the tool's cooldown and can only break it off to fight or dodge.
 */
import {
  HIT_RANGE,
  ITEMS,
  NODES,
  XP_REWARDS,
  addItem,
  gatherPowerWith,
  gatherTool,
  slotLevel,
  weaponStats,
  type NodeKind,
} from '../../shared/index';
import { mayGather, paySwing, refuseToast, startGather } from './action';
import { classGatherPower, classGatherXp } from './classes';
import { wearWeapon } from './durability';
import { featAdd } from './feats';
import type { Game, Session } from './game';
import { attackCooldownMult, type Player } from './players';
import { survivalRandom } from './survival';
import { gatherYieldMult, raceGatherExtra } from './talentHooks';
import { nodeState } from './world';
import { giveXp } from './xp';

type Msg = Record<string, unknown>;

/** The hint for a node nothing in the bag can gather. */
export function needToolText(p: Player, kind: NodeKind): string {
  const tool = NODES[kind].tool;
  const verb = kind === 'tree' ? 'chặt cây' : kind === 'rock' ? 'đập đá' : `thu ${NODES[kind].name.toLowerCase()}`;
  if (!tool) return `Không ${verb} được`;
  const broken = p.inv.find((sl) => !!sl && !!ITEMS[sl.item].gather?.[kind]);
  if (broken) return `${ITEMS[broken.item].icon} ${ITEMS[broken.item].name} đã hỏng: sửa ở bàn chế tạo hoặc nhờ thợ rèn`;
  return `Muốn ${verb} cần có ${ITEMS[tool].icon} ${ITEMS[tool].name} trong túi`;
}

export function handleGather(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || p.dungeon || typeof m.id !== 'string') return; // no nodes on floors and in rooms
  const world = game.world;
  const node = world.nodes.get(m.id);
  if (!node) return;
  const cx = node.x + 0.5;
  const cy = node.y + 0.5;
  if (Math.hypot(cx - p.x, cy - p.y) > HIT_RANGE + 0.5) return;
  const def = NODES[node.kind];
  const at = gatherTool(p.inv, node.kind);
  if (at === null) {
    refuseToast(game, s, p, needToolText(p, node.kind));
    return;
  }
  const slot = at >= 0 ? p.inv[at] : null;
  const held = slot?.item ?? null;
  // Class passives and the gather_boost status (classes.ts classGatherPower).
  const power = classGatherPower(game, p, gatherPowerWith(held, node.kind, p.eff, slotLevel(slot)));
  if (!mayGather(game, p) || !paySwing(game, s, p)) return;
  startGather(game, p, weaponStats(held).cooldown * attackCooldownMult(p, world.simTime), held ?? undefined);
  p.a = Math.atan2(cy - p.y, cx - p.x);
  const dmg = Math.min(power, node.hp);
  const parts: string[] = [];
  let units = 0;
  let overflow = false;
  // Round B: lucky_gather talent, a hit may pay twice (talentHooks gatherYieldMult; node hp loses dmg once).
  const yieldMult = gatherYieldMult(p);
  if (yieldMult > 1) parts.push('🍀');
  let extra = raceGatherExtra(p, def.tool === 'stone_pickaxe'); // on the first drop
  for (const drop of def.drops) {
    const qty = Math.floor(dmg * drop.perPower) * yieldMult + extra;
    extra = 0;
    if (qty <= 0) continue;
    const got = qty - addItem(p.inv, drop.item, qty);
    if (got > 0) parts.push(`+${got} ${ITEMS[drop.item].icon}`);
    if (got < qty) overflow = true;
    units += got;
  }
  // Survival 2026-12-18: bonus drops (gravel from rocks, seeds from bushes), one roll per hit.
  for (const b of def.bonus ?? []) {
    if (dmg <= 0 || survivalRandom() >= b.chance) continue;
    const got = b.qty - addItem(p.inv, b.item, b.qty);
    if (got > 0) parts.push(`+${got} ${ITEMS[b.item].icon}`);
    if (got < b.qty) overflow = true;
  }
  const xp = classGatherXp(p, units * XP_REWARDS.gatherPerUnit);
  if (xp > 0) parts.push(`· +${xp} XP`);
  if (parts.length) game.send(s, { t: 'fx', kind: 'text', x: cx, y: cy, text: parts.join(' ') });
  if (overflow) game.toast(s, 'Túi đồ đã đầy', 'error');
  node.hp -= dmg;
  if (slot) wearWeapon(game, p, slot); // tools wear on what they are made for
  if (node.hp <= 0) {
    world.removeNode(node);
    if (node.kind === 'tree') featAdd(p, 'trees', 1); // feat counters (feats.ts)
    else if (NODES[node.kind].tool === 'stone_pickaxe') {
      featAdd(p, 'ores', 1);
      game.gods.deed(p, 'mine');
    }
    game.broadcastWorld({ t: 'nodeGone', id: node.id });
  } else {
    game.broadcastWorld({ t: 'node', node: nodeState(node) });
  }
  giveXp(game, p, xp);
  game.party.quests.onGather(p, node.kind, units, node.x, node.y);
}

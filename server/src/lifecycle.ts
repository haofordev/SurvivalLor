/**
 * Lifecycle (agent T, 2026-12-18; rules in shared/lifecycle.ts):
 * - the world clock pauses while nobody is in the world (clockPaused, called by Game.step);
 * - raids: per-home raid log, the offline cap on raider damage, the dawn raid report (raidDamage, onMonsterKilled,
 *   deliverRaidReports);
 * - permadeath: the end of a character (onPlayerDeath, from combat.ts damagePlayer) and the fresh start
 *   (permadeathRestart, from players.ts handleRespawn);
 * - registration admin commands (handleLifecycleAdmin) and the "account waits for approval" notice.
 * Hooks into the shared files are one line each; everything else lives here.
 */
import {
  DEATH_CAUSES,
  HOUSE_BREACH,
  INVITE_MAX_DAYS,
  INVITE_MAX_USES,
  MONSTERS,
  RAID_OFFLINE_FLOOR,
  RAID_REPORTS_KEPT,
  REGISTRATION_LABELS,
  isRegistrationMode,
  type BuildingType,
  type DeathInfo,
  type MonsterKind,
  type RaidReport,
  type S2C,
} from '../../shared/index';
import { removeBuilding } from './buildings';

import { damageBuilding, damagePlayer, type Attacker } from './combat';
import { noteRaidHit } from './alerts';
import { permadeathOn, registrationMode } from './config';
import type { Game, Session } from './game';
import { log, logError } from './log';
import type { Monster } from './monsters';
import { createPlayer, worldSpawnPoint, type Player } from './players';
import { forgetGuest } from './share';
import { isInt } from './util';
import type { Building } from './world';

// ---------------------------------------------------------------- Active world time

const pausedGames = new WeakMap<Game, boolean>();

/**
 * True while nobody is in the world (open world, dungeon floors and lairs alike): Game.step then skips the whole
 * simulation (clock, vitals, monsters, structures…). The first pause saves the world once. No catch-up afterwards:
 * Game.step clamps its dt, and the step after a pause only sees one tick.
 */
export function clockPaused(game: Game): boolean {
  const empty = game.allPlayers().length === 0;
  const was = pausedGames.get(game) ?? false;
  if (empty !== was) {
    pausedGames.set(game, empty);
    if (empty) {
      log(`World clock paused: nobody in the world (day ${game.world.day})`);
      void game.save(false, 'clock paused');
    } else log(`World clock resumed (day ${game.world.day})`);
  }
  return empty;
}

// ---------------------------------------------------------------- Per-player life data (saved with the player)

export interface LifeState {
  /** World day this character was created. */
  bornDay: number;
  /** Monsters killed by this character. */
  kills: number;
  /** Unread raid reports (oldest first, at most RAID_REPORTS_KEPT). */
  reports: RaidReport[];
  /** Permadeath: the death screen of this (dead) character. */
  death: DeathInfo | null;
}

export type LifeSave = Partial<LifeState>;

const lives = new WeakMap<Player, LifeState>();

/** The life data of a player (created on first use; `bornDay` -1 = not known yet, set on entering the world). */
export function lifeOf(p: Player): LifeState {
  let l = lives.get(p);
  if (!l) {
    l = { bornDay: -1, kills: 0, reports: [], death: null };
    lives.set(p, l);
  }
  return l;
}

const num = (v: unknown, min: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : fallback);

export function lifeFromSave(p: Player, raw: unknown): void {
  const r = (raw && typeof raw === 'object' ? raw : {}) as LifeSave;
  const l = lifeOf(p);
  l.bornDay = num(r.bornDay, 1, 1);
  l.kills = num(r.kills, 0, 0);
  l.reports = Array.isArray(r.reports) ? r.reports.filter((x) => x && typeof x === 'object' && isInt(x.day)).slice(-RAID_REPORTS_KEPT) : [];
  l.death = r.death && typeof r.death === 'object' && typeof r.death.cause === 'string' ? r.death : null;
}

export function lifeToSave(p: Player): LifeSave {
  const l = lifeOf(p);
  return { bornDay: l.bornDay, kills: l.kills, ...(l.reports.length ? { reports: l.reports } : {}), ...(l.death ? { death: l.death } : {}) };
}

/** Game.enterWorld, right after the welcome: birth day of a new character, unread raid reports, the death screen. */
export function onEnterWorld(game: Game, s: Session, p: Player): void {
  const l = lifeOf(p);
  if (l.bornDay < 0) l.bornDay = game.world.day;
  if (l.reports.length) {
    game.send(s, { t: 'raidReport', reports: l.reports });
    l.reports = [];
  }
  if (p.dead && l.death && permadeathOn(game.cfg)) game.send(s, { t: 'death', info: l.death });
}

// ---------------------------------------------------------------- Raids

interface RaidLog {
  day: number;
  /** Monster id → kind of every monster that hit (or was sent against) this home. */
  attackers: Map<string, MonsterKind>;
  hits: number;
  damaged: Set<string>;
  destroyed: Partial<Record<BuildingType, number>>;
  killed: number;
  killers: Map<string, number>;
  offline: boolean;
}

const raidLogs = new WeakMap<Game, Map<string, RaidLog>>();

function logsOf(game: Game): Map<string, RaidLog> {
  let m = raidLogs.get(game);
  if (!m) {
    m = new Map();
    raidLogs.set(game, m);
  }
  return m;
}

function raidLog(game: Game, ownerKey: string): RaidLog {
  const logs = logsOf(game);
  let r = logs.get(ownerKey);
  if (!r) {
    r = { day: game.world.day, attackers: new Map(), hits: 0, damaged: new Set(), destroyed: {}, killed: 0, killers: new Map(), offline: false };
    logs.set(ownerKey, r);
  }
  return r;
}

/** A guardian of this home is in the open world: the owner or a town member (same rule as night waves). */
export function guardianOnline(game: Game, ownerKey: string): boolean {
  const core = game.world.coreOf(ownerKey);
  if (core) return game.houses.defended(core);
  if (game.present(ownerKey)) return true;
  const town = game.towns.townOf(ownerKey);
  return !!town && town.members.some((k) => game.present(k));
}

/**
 * The HP a raider hit may take from `b` right now: all of it while a guardian is online, else only down to
 * RAID_OFFLINE_FLOOR of its max HP (so nothing is destroyed); a house stays above the breach line.
 */
export function cappedRaidDamage(game: Game, b: Building, amount: number): number {
  if (!(amount > 0)) return 0;
  if (guardianOnline(game, b.ownerKey)) return amount;
  const floor = b.type === 'core' ? Math.floor(b.maxHp * HOUSE_BREACH) + 1 : Math.ceil(b.maxHp * RAID_OFFLINE_FLOOR);
  return Math.max(0, Math.min(amount, b.hp - floor));
}

/** A monster's hit on a building or house (monsters.ts hitBuilding): logged, capped while the home is offline. */
export function raidDamage(game: Game, m: Monster, b: Building, amount: number): void {
  const r = raidLog(game, b.ownerKey);
  r.attackers.set(m.id, m.kind);
  r.hits++;
  const dmg = cappedRaidDamage(game, b, amount);
  if (dmg < amount) r.offline = true;
  if (dmg > 0) {
    r.damaged.add(b.id);
    damageBuilding(game, b, dmg, true);
    if (!game.world.buildings.has(b.id)) r.destroyed[b.type] = (r.destroyed[b.type] ?? 0) + 1;
  } else {
    noteRaidHit(game, b.ownerKey);
    game.sendNear(b.x + 0.5, b.y + 0.5, { t: 'fx', kind: 'text', x: b.x + 0.5, y: b.y + 0.2, text: '🛡️' });
  }
}


/** combat.ts damageMonster, right after a monster died: kills of this life, raiders killed in the raid log. */
export function onMonsterKilled(game: Game, m: Monster, attacker?: Attacker): void {
  const player = attacker && 'player' in attacker ? attacker.player : undefined;
  if (player) lifeOf(player).kills++;
  if (m.zone && !game.rooms.byZone(m.zone)) return;
  const coreId = m.raidCoreId ?? m.hitCoreId;
  if (!coreId) return;
  const core = game.world.buildings.get(coreId);
  if (!core || core.type !== 'core') return;
  const logs = logsOf(game);
  // A raider killed before it hit anything still counts when it was sent against this home.
  if (!logs.has(core.ownerKey) && !m.raidCoreId) return;
  const r = raidLog(game, core.ownerKey);
  r.attackers.set(m.id, m.kind);
  r.killed++;
  const name = player ? player.display : attacker && 'towerOwner' in attacker ? '🗼 Tháp canh' : '☀️ Nắng, bẫy';
  r.killers.set(name, (r.killers.get(name) ?? 0) + 1);
}

function toReport(r: RaidLog): RaidReport {
  const attackers: Partial<Record<MonsterKind, number>> = {};
  for (const kind of r.attackers.values()) attackers[kind] = (attackers[kind] ?? 0) + 1;
  return {
    day: r.day,
    attackers,
    hits: r.hits,
    damaged: r.damaged.size,
    destroyed: { ...r.destroyed },
    killed: r.killed,
    killers: [...r.killers].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    offline: r.offline,
  };
}

/**
 * Dawn (Game.onDawn): every home with raid activity gets its report: sent at once when the owner is in the game,
 * else kept with the player (RAID_REPORTS_KEPT) for their next login. The logs start over.
 */
export function deliverRaidReports(game: Game): void {
  const logs = logsOf(game);
  for (const [key, r] of logs) {
    if (!r.hits && !r.killed) continue;
    const p = game.players.get(key);
    if (!p) continue;
    const report = toReport(r);
    const s = game.sessionOf(key);
    if (s?.inWorld && s.player === p) game.send(s, { t: 'raidReport', reports: [report] });
    else {
      const l = lifeOf(p);
      l.reports = [...l.reports, report].slice(-RAID_REPORTS_KEPT);
    }
    log(`Raid report for ${p.name} (night ${r.day}): ${r.hits} hit(s), ${r.damaged.size} damaged, ${r.killed} killed${r.offline ? ', offline cap' : ''}`);
  }
  logs.clear();
}

// ---------------------------------------------------------------- Permadeath

/** What killed them, as shown on the death screen. */
export function deathCause(by: string | undefined): string {
  if (!by) return 'Không rõ';
  if (DEATH_CAUSES[by]) return DEATH_CAUSES[by];
  const kind = by.split(/[\s:]/)[0];
  const def = (MONSTERS as Record<string, { name: string } | undefined>)[kind];
  return def ? def.name : 'Không rõ';
}

/**
 * Removes everything a character left in the world: buildings (walls, structures, chests with their contents)
 * and the home core, town membership, market listings (escrow lost), lair reward eligibility, open trades, raid
 * log, and frees the home site (the next character gets a new one, like a brand-new player).
 * Market, lairs and towns keep these lists private; reached by a cast so their files need no new methods.
 */
export function wipeFootprint(game: Game, key: string): { buildings: number } {
  const world = game.world;
  let n = 0;
  const home = world.coreOf(key);
  if (home) game.rooms.closeHouse(home); // whoever is inside stands at the door
  for (const b of [...world.buildings.values()]) {
    if (b.ownerKey !== key) continue;
    if (b.type === 'core') {
      if (!world.removeBuilding(b)) continue;
      game.broadcastWorld({ t: 'buildingGone', id: b.id });
    } else removeBuilding(game, b, 'admin');
    n++;
  }
  game.sites.release(key);
  game.trades.onLeave(key);
  game.party.quests.forgetCredit(key); // stays in the party, without credit for its quest
  logsOf(game).delete(key);
  try {
    const t = game.towns.townOf(key);
    if (t) {
      const name = game.players.get(key)?.display ?? key;
      (game.towns as unknown as { removeMember(t: unknown, key: string, note: string): void }).removeMember(t, key, `💀 ${name} đã chết, rời thị trấn`);
    }
  } catch (err) {
    logError(`Permadeath: town cleanup of ${key} failed:`, err);
  }
  try {
    const market = game.market as unknown as { listings?: Map<string, { sellerKey: string }>; dirty?: () => void };
    let gone = 0;
    for (const [id, l] of market.listings ?? []) {
      if (l.sellerKey !== key) continue;
      market.listings!.delete(id);
      gone++;
    }
    if (gone) market.dirty?.call(game.market);
  } catch (err) {
    logError(`Permadeath: market cleanup of ${key} failed:`, err);
  }
  try {
    const lairs = game.lairs as unknown as { recs?: Map<string, { eligible: Set<string>; claimed: Set<string> }> };
    for (const r of lairs.recs?.values() ?? []) {
      r.eligible.delete(key);
      r.claimed.delete(key);
    }
  } catch (err) {
    logError(`Permadeath: lair cleanup of ${key} failed:`, err);
  }
  return { buildings: n };
}

/**
 * combat.ts damagePlayer, when a player dies. Permadeath off: false (the old "đã gục ngã" line, respawn later).
 * On: the death screen data (saved with the player, sent now), the account's lives record, a chat line to everyone,
 * and the character's footprint wiped from the world. The dead character stays until "Bắt đầu lại".
 */
export function onPlayerDeath(game: Game, p: Player, by?: string): boolean {
  if (!permadeathOn(game.cfg)) return false;
  const l = lifeOf(p);
  const day = game.world.day;
  const days = Math.max(0, day - (l.bornDay < 0 ? day : l.bornDay));
  const prev = game.accounts.find(p.key)?.lives ?? { count: 0, bestDays: 0, bestLevel: 0 };
  l.death = {
    cause: deathCause(by),
    day,
    days,
    level: p.level,
    kills: l.kills,
    lives: prev.count + 1,
    bestDays: Math.max(prev.bestDays, days),
    bestLevel: Math.max(prev.bestLevel, p.level),
  };
  void game.accounts.recordLife(p.key, days, p.level).catch((err: unknown) => logError('Saving the lives record failed:', err));
  game.systemChat(`💀 ${p.display} đã chết ở ngày ${day} (cấp ${p.level})`);
  const footprint = wipeFootprint(game, p.key);
  game.npcs.ai.raids.forget(p.key); // settlement raid points end with the character
  log(`PERMADEATH ${p.name}: ${l.death.cause}, day ${day}, ${days} day(s) lived, level ${p.level}, ${l.kills} kill(s); ${footprint.buildings} building(s) removed`);
  const s = game.sessionOf(p.key);
  if (s && s.player === p) game.send(s, { t: 'death', info: l.death });
  return true;
}

/**
 * players.ts handleRespawn while permadeath is on: out of the dungeon / lair, then a brand-new character (level 1,
 * nothing kept) with a new home site; the look picker and the Talent Wheel come again (enterWorld sends the welcome).
 */
export function permadeathRestart(game: Game, s: Session, p: Player): boolean {
  if (!permadeathOn(game.cfg)) return false;
  if (p.dungeon) game.dungeons.exitForRespawn(s, p);
  // Died while permadeath was off (or before this build): end the old life properly first.
  if (!lifeOf(p).death) {
    void game.accounts.recordLife(p.key, Math.max(0, game.world.day - Math.max(1, lifeOf(p).bornDay)), p.level).catch(() => undefined);
    wipeFootprint(game, p.key);
  }
  const spot = worldSpawnPoint(game.world);
  const fresh = createPlayer(p.key, s.name, spot.x, spot.y);
  fresh.display = s.display;
  fresh.isAdmin = s.isAdmin;
  if (p.partyPaid) fresh.partyPaid = p.partyPaid; // the daily cap is the player's, not the character's
  lifeOf(fresh).bornDay = game.world.day;
  game.players.set(p.key, fresh);
  s.player = null;
  s.inWorld = false;
  s.openChest = null;
  game.enterWorld(s);
  log(`${p.name} starts a new life (day ${game.world.day})`);
  return true;
}

// ---------------------------------------------------------------- Registration admin (accounts.json, config.json)

function accountsMsg(game: Game): S2C {
  return { t: 'adminAccounts', mode: registrationMode(game.cfg), invites: game.accounts.inviteList(), pending: game.accounts.pendingList() };
}

function sendToAdmins(game: Game, msg: S2C): void {
  for (const s of game.sessions.values()) if (s.isAdmin) game.send(s, msg);
}

/** http.ts: a self-registered account waits for approval. */
export function notifyPendingAccount(game: Game, username: string): void {
  for (const s of game.sessions.values()) if (s.isAdmin) game.toast(s, `🎟️ ${username} chờ duyệt tài khoản (⚙ Admin → Đăng ký)`);
  sendToAdmins(game, accountsMsg(game));
}

/** Admin commands of the registration controls. True = handled. */
export function handleLifecycleAdmin(game: Game, s: Session, m: Record<string, unknown>): boolean {
  const refresh = () => sendToAdmins(game, accountsMsg(game));
  switch (m.cmd) {
    case 'accounts':
      game.send(s, accountsMsg(game));
      return true;
    case 'registrationMode': {
      if (!isRegistrationMode(m.mode)) {
        game.toast(s, 'Chế độ đăng ký không hợp lệ', 'error');
        return true;
      }
      game.cfg.registration = m.mode;
      const save = (game as unknown as { saveConfig?: () => Promise<void> }).saveConfig;
      save?.call(game).catch((err: unknown) => logError('Saving config.json failed:', err));
      log(`Registration mode set to ${m.mode} by ${s.name}`);
      game.toast(s, `Đăng ký: ${REGISTRATION_LABELS[m.mode]}`);
      refresh();
      return true;
    }
    case 'inviteCreate': {
      const maxUses = m.maxUses;
      const days = m.days === undefined ? 0 : m.days;
      if (!isInt(maxUses) || !isInt(days)) {
        game.toast(s, `Lượt dùng 1–${INVITE_MAX_USES}, số ngày 0–${INVITE_MAX_DAYS}`, 'error');
        return true;
      }
      void game.accounts.createInvite(s.name, maxUses, days).then((r) => {
        if (!r.ok) return game.toast(s, r.error, 'error');
        log(`Invite code ${r.code.code} (${maxUses} use(s)${days ? `, ${days} day(s)` : ''}) created by ${s.name}`);
        game.toast(s, `🎟️ Mã mời mới: ${r.code.code}`);
        refresh();
      });
      return true;
    }
    case 'inviteRevoke': {
      const code = typeof m.code === 'string' ? m.code : '';
      void game.accounts.revokeInvite(code).then((ok) => {
        if (!ok) return game.toast(s, 'Không có mã mời này', 'error');
        log(`Invite code ${code} revoked by ${s.name}`);
        game.toast(s, `Đã thu hồi mã ${code.toUpperCase()}`);
        refresh();
      });
      return true;
    }
    case 'kill': {
      // Testing aid (smoke): an online player dies at once (permadeath applies like any death).
      const name = typeof m.name === 'string' ? m.name.trim().toLowerCase() : '';
      const target = game.sessions.get(name)?.player;
      if (!target || target.dead) {
        game.toast(s, `Không tìm thấy người chơi còn sống đang online: ${name}`, 'error');
        return true;
      }
      log(`Admin ${s.name} killed ${target.name}`);
      damagePlayer(game, target, Number.MAX_SAFE_INTEGER, { by: 'admin' });
      return true;
    }
    case 'accountApprove':
    case 'accountReject': {
      const approve = m.cmd === 'accountApprove';
      const name = typeof m.username === 'string' ? m.username.trim() : '';
      void game.accounts.decidePending(name, approve).then((r) => {
        if (!r.ok) return game.toast(s, r.error, 'error');
        if (!approve) {
          const key = r.account.username.toLowerCase();
          game.party.forget(key);
          forgetGuest(game, key); // no guest list keeps a deleted account
        }
        log(`Account ${r.account.username} ${approve ? 'approved' : 'rejected (deleted)'} by ${s.name}`);
        game.toast(s, approve ? `Đã duyệt ${r.account.username}` : `Đã từ chối và xóa ${r.account.username}`);
        refresh();
      });
      return true;
    }
  }
  return false;
}

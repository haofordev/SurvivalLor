/**
 * Lifecycle rules (agent T, 2026-12-18): the world clock, raids while the home is offline, permadeath and
 * registration controls. Server: server/src/lifecycle.ts (clock, raids, death), server/src/auth.ts + http.ts
 * (registration). Client: client/src/ui/lifecycle.ts (death screen, raid report), client/src/ui/registration.ts.
 *
 * 1. Active world time: Game.step does nothing gameplay-wise while no player is in the world (open world, dungeon
 *    or lair). Day / night, spoilage, structures, cooldowns, respawns, crops… all stop; nothing catches up later.
 * 2. Raids survive logout: a night wave goes to a home whose owner or a town member is in the open world at wave
 *    time. Raiders that exist keep going after everyone of that home logs out. While no guardian of the home is in
 *    the open world, a raider hit can never bring a building below RAID_OFFLINE_FLOOR of its max HP and destroys
 *    nothing. Towers and spikes keep working. Each home keeps a raid log of the night; at dawn the owner gets a
 *    "🛡️ Báo cáo đêm N" (S2C raidReport) at once if online, else on the next login (saved with the player).
 * 3. Permadeath (config.json `permadeath`, default true; env PERMADEATH=0 / 1 overrides): dying ends the character.
 *    Everything of the character goes (level, items, gear, classes, skills, talents, essence, blueprints, quests,
 *    lore, map, lair rewards, story), their buildings and home core are removed, they leave their town, market
 *    listings are lost. Account, password, nickname and admin flag stay. The death screen (S2C death) shows what
 *    killed them and the best lives of the account; "Bắt đầu lại" (C2S respawn) makes a brand-new character with a
 *    new home site, look picker and Talent Wheel. Off: respawn as before, keep everything.
 * 4. Registration (config.json `registration`): 'open' (anyone), 'invite' (needs an admin invite code),
 *    'approval' (account waits for the admin), 'closed' (admin creates accounts only). GET /api/registration → { mode }.
 */
import type { BuildingType, MonsterKind } from './types';

// ---------------------------------------------------------------- Registration

export type RegistrationMode = 'open' | 'invite' | 'approval' | 'closed';
export const REGISTRATION_MODES: readonly RegistrationMode[] = ['open', 'invite', 'approval', 'closed'];
export const REGISTRATION_LABELS: Record<RegistrationMode, string> = {
  open: 'Mở: ai cũng tự tạo được',
  invite: 'Cần mã mời',
  approval: 'Admin duyệt từng tài khoản',
  closed: 'Đóng: chỉ admin tạo',
};

export function isRegistrationMode(v: unknown): v is RegistrationMode {
  return typeof v === 'string' && (REGISTRATION_MODES as readonly string[]).includes(v);
}

/** GET /api/registration */
export interface RegistrationInfo {
  mode: RegistrationMode;
}

/** Invite codes: INVITE_CODE_LEN characters of INVITE_ALPHABET (no look-alikes), matched case-insensitively. */
export const INVITE_CODE_LEN = 8;
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_MAX_USES = 100;
export const INVITE_MAX_DAYS = 365;
/** At most this many invite codes are kept (the oldest used-up / expired ones go first). */
export const INVITE_MAX_CODES = 200;

export function normalizeInvite(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}

export interface InviteView {
  code: string;
  uses: number;
  maxUses: number;
  /** ms epoch, null = never expires. */
  expiresAt: number | null;
  createdBy: string;
  /** Expired or used up: no longer accepted. */
  dead: boolean;
}

export interface PendingAccountView {
  username: string;
  nick?: string;
  createdAt: string;
}

// ---------------------------------------------------------------- Raids

/** No guardian online: a raider hit never takes a building below this fraction of its max HP (and destroys nothing). */
export const RAID_OFFLINE_FLOOR = 0.25;
/** Pending (unread) raid reports kept per player; older ones drop. */
export const RAID_REPORTS_KEPT = 3;

export interface RaidReport {
  /** The night of day N (Báo cáo đêm N). */
  day: number;
  /** Monsters that attacked this home, by kind. */
  attackers: Partial<Record<MonsterKind, number>>;
  /** Raider hits on the home's buildings (core included). */
  hits: number;
  /** Buildings that lost HP. */
  damaged: number;
  /** Buildings destroyed, by type. */
  destroyed: Partial<Record<BuildingType, number>>;
  /** Raiders killed, and by whom (display names; 'Tháp' / 'Bẫy' for towers and spikes). */
  killed: number;
  killers: { name: string; n: number }[];
  /** No guardian was online for part of the raid: the offline cap protected the buildings. */
  offline: boolean;
}

// ---------------------------------------------------------------- Permadeath

export interface DeathInfo {
  /** What killed them, as shown ("Xác sống", "Đói", …). */
  cause: string;
  /** World day of the death. */
  day: number;
  /** Days survived by this character (death day − birth day). */
  days: number;
  level: number;
  kills: number;
  /** Lives of this account so far (this one included) and the best of them. */
  lives: number;
  bestDays: number;
  bestLevel: number;
}

/** Death causes that are not monsters (damagePlayer opts.by). */
export const DEATH_CAUSES: Record<string, string> = {
  hunger: 'Đói',
  thirst: 'Khát',
  cold: 'Rét',
  heat: 'Say nắng',
  sick: 'Bệnh',
  poison: 'Trúng độc',
  bleed: 'Chảy máu',
  burn: 'Bỏng',
  drown: 'Đuối nước',
  status: 'Vết thương',
  admin: 'Quản trị viên',
};

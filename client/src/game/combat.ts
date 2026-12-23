/**
 * Action combat on the client: what the attack, guard and dodge buttons do, predicted with the same table as the server
 * (shared/action.ts canStart). Knows nothing of drawing or gathering targets: Game.ts gives it a CombatHost and reads `st`.
 *
 * - Attack: a press swings at once (or is remembered for BUFFER_SEC). Weapons with the charge trait (bow, greatsword) draw while the button
 *   is held and strike on release. The others: still holding when the weapon is ready again charges the heavy attack.
 *   `auto` weapons (wand) repeat while held.
 * - Guard is held; it comes back by itself after an attack or a dodge while the button is still down.
 * - The server decides. A refused action only means a swing that hits nothing; stagger and lost holds come back with SelfAct.
 * Times are seconds of performance.now().
 */
import {
  AIM,
  BUFFER_SEC,
  CAST_LOCK_SEC,
  COMBO_WINDOW_SEC,
  DODGE,
  GUARD,
  HEAVY_MOVE,
  IDLE,
  ITEMS,
  MOVESET,
  PARRY,
  actionMove,
  canStart,
  dodgeCost,
  guardOf,
  weaponStats,
  type ActionKind,
  type ActionState,
  type AttackMove,
  type C2S,
  type CombatPerk,
  type GuardDef,
  type MoveSet,
  type SelfAct,
  type WeaponCat,
  type WeaponStats,
  type ItemId,
} from '../../../shared/index';

export interface CombatHost {
  send(m: C2S): void;
  weapon(): WeaponStats;
  /** Move set of the hand. */
  cat(): WeaponCat | 'fist' | 'tool';
  /** Identity of the held item: a change drops charge and guard. */
  heldKey(): string;
  shield(): boolean;
  perk(): CombatPerk | undefined;
  /** Seconds between attacks now, and that ÷ the weapon's own cooldown. */
  cooldown(): number;
  speedK(): number;
  stamina(): { cur: number; max: number };
  pay(stamina: number): void;
  /** Takes one arrow; false = none left (the host says so). */
  takeAmmo(): boolean;
  /** Where the attack goes, radians. */
  aim(): number;
  /** Direction of a dodge: the movement keys, else the facing. */
  dodgeDir(): number;
  rooted(): boolean;
  tired(): void;
  /** An own action began (animation, sound, trails). */
  began(st: ActionState, move: AttackMove | null, charge: number): void;
}

/** Messages leave this much after the weapon is ready, so jitter does not make them early. */
const LATE = 0.03;
/** A local hold the server does not have for this long is over. */
const HOLD_CHECK_SEC = 0.45;

const nowSec = (): number => performance.now() / 1000;

/** Move set of an item in the hand. */
export function moveCat(item: ItemId | null | undefined): WeaponCat | 'fist' | 'tool' {
  return weaponStats(item ?? null).cat ?? (item && ITEMS[item].damage ? 'tool' : 'fist');
}

export class ActionClient {
  st: ActionState = { ...IDLE };
  /** The weapon may attack again. */
  readyAt = -1e9;
  attackHeld = false;
  guardHeld = false;
  /** Bow / crossbow: aiming (guard button). */
  aiming = false;
  riposteUntil = -1e9;
  /** Charge counts from here. */
  chargeFrom = 0;
  /** The dodge failed for stamina at (HUD blink). */
  tiredAt = -1e9;
  private next = 0;
  private comboUntil = -1e9;
  private dodges = 0;
  private dodgeAt = -1e9;
  private parryUsed = false;
  private guard: GuardDef | null = null;
  private held = '';
  private buf: { kind: ActionKind; until: number; run: () => void } | null = null;
  private wasCharged = false;

  constructor(private readonly h: CombatHost) {}

  private get set(): MoveSet {
    return MOVESET[this.h.cat()];
  }
  private get traitCharge(): { sec: number } | null {
    const t = this.h.weapon().trait;
    return t?.kind === 'charge' ? t : null;
  }
  /** Seconds to a full charge with this weapon; 0 = it cannot charge. */
  get chargeSec(): number {
    return (this.traitCharge?.sec ?? this.set.heavy?.sec ?? 0) * (this.h.perk()?.chargeMult ?? 1);
  }
  get guardDef(): GuardDef | null {
    return guardOf(this.h.cat(), this.h.shield());
  }
  /** Charged 0..1; -1 = not charging. */
  charge(now = nowSec()): number {
    return this.st.kind === 'charge' && this.chargeSec > 0 ? Math.max(0, Math.min(1, (now - this.chargeFrom) / this.chargeSec)) : -1;
  }
  /** Holding a guard up (not aiming). */
  get guarding(): boolean {
    return this.st.kind === 'guard';
  }
  /** In a fight action now: nothing else (gathering, talking) may start. */
  can(kind: ActionKind, now = nowSec()): boolean {
    return canStart(this.st, kind, now);
  }
  move(now = nowSec()): number {
    return actionMove(this.st, now, this.set.move) * (this.aiming && this.st.kind !== 'dodge' ? GUARD.move + 0.15 : 1);
  }
  /** Tiles a second of the running dodge (0 = none) for a frame of `dt` seconds. */
  dodgeSpeed(now = nowSec(), dt = 0): number {
    if (this.st.kind !== 'dodge') return 0;
    // The last frame moves only for the time that is left: always the same distance.
    const left = this.st.hitEnd - (now - dt);
    if (left <= 0) return 0;
    const v = (DODGE.dist * (this.h.perk()?.dodgeMult ?? 1)) / DODGE.sec;
    return dt > 0 ? v * Math.min(1, left / dt) : v;
  }
  /** Stamina of the next dodge. */
  dodgeCost(now = nowSec()): number {
    return dodgeCost(this.h.stamina().max, now - this.dodgeAt <= DODGE.chainSec ? this.dodges : 0);
  }
  /** Range factor of the aim. */
  get aimRange(): number {
    return this.aiming ? AIM.range : 1;
  }

  /** Death, another map, a lost window: nothing is held and nothing runs. */
  reset(): void {
    if (this.st.kind === 'charge') this.h.send({ t: 'charge', on: false });
    if (this.st.kind === 'guard' || this.aiming) this.h.send({ t: 'guard', on: false });
    this.st = { ...IDLE };
    this.attackHeld = this.guardHeld = this.aiming = false;
    this.buf = null;
    this.next = 0;
  }

  // ---------------------------------------------------------------- attack

  pressAttack(): void {
    this.attackHeld = true;
    if (this.traitCharge) this.update();
    else this.tryAttack();
  }

  releaseAttack(): void {
    if (!this.attackHeld) return;
    this.attackHeld = false;
    const now = nowSec();
    if (this.st.kind === 'charge') {
      if (this.traitCharge) {
        if (now >= this.chargeFrom) this.swing(false, this.charge(now));
        else this.queue('attack', () => this.swing(false, 0), this.chargeFrom - now + BUFFER_SEC);
      } else if (now - this.chargeFrom >= this.chargeSec) this.swing(true, 1);
      else {
        this.h.send({ t: 'charge', on: false });
        this.st = { ...IDLE };
      }
    } else if (this.traitCharge) this.queue('attack', () => this.swing(false, 0)); // a tap too quick to draw
  }

  private tryAttack(): void {
    if (this.ready('attack')) this.swing(false, 0);
    else this.queue('attack', () => this.swing(false, 0));
  }

  private ready(kind: ActionKind, now = nowSec()): boolean {
    return canStart(this.st, kind, now) && (kind !== 'attack' || now >= this.readyAt);
  }

  private queue(kind: ActionKind, run: () => void, sec = BUFFER_SEC): void {
    this.buf = { kind, run, until: nowSec() + sec };
  }

  private swing(heavy: boolean, charge: number): void {
    const now = nowSec();
    const w = this.h.weapon();
    const set = this.set;
    const hv = heavy ? set.heavy : undefined;
    const wasCharge = this.st.kind === 'charge';
    const drop = (): void => {
      if (!wasCharge) return;
      this.h.send({ t: 'charge', on: false });
      this.st = { ...IDLE };
    };
    const cost = w.stamina * (hv?.stamina ?? 1);
    if (this.h.stamina().cur < cost) {
      this.h.tired();
      return drop();
    }
    if (!this.h.takeAmmo()) return drop();
    const a = this.h.aim();
    this.h.send({ t: 'attack', a, ...(this.traitCharge ? { charge: Math.round(Math.max(0, charge) * 100) / 100 } : {}), ...(hv ? { heavy: 1 as const } : {}) });
    this.h.pay(cost);
    const idx = now <= this.comboUntil ? this.next % set.moves.length : 0;
    const mv = hv ?? set.moves[idx];
    const k = this.h.speedK();
    const hitAt = now + mv.windup * k;
    const hitEnd = hitAt + mv.active * k;
    this.st = { kind: 'attack', start: now, hitAt, hitEnd, end: Math.max(hitEnd, now + this.h.cooldown()), move: hv ? HEAVY_MOVE : idx, cancel: set.dodgeCancel, a };
    this.readyAt = this.st.end + LATE;
    this.next = hv ? 0 : idx + 1;
    this.comboUntil = this.st.end + COMBO_WINDOW_SEC;
    this.riposteUntil = -1e9;
    this.h.began(this.st, mv, charge);
  }

  // ---------------------------------------------------------------- dodge

  pressDodge(): void {
    if (this.ready('dodge')) this.dodge();
    else this.queue('dodge', () => this.dodge());
  }

  private dodge(): void {
    const now = nowSec();
    if (this.h.rooted()) return;
    const cost = this.dodgeCost(now);
    if (this.h.stamina().cur < cost) {
      this.tiredAt = now;
      this.h.tired();
      return;
    }
    const a = this.h.dodgeDir();
    this.h.send({ t: 'dodge', a });
    this.h.pay(cost);
    this.dodges = now - this.dodgeAt <= DODGE.chainSec ? this.dodges + 1 : 1;
    this.dodgeAt = now;
    const hitEnd = now + DODGE.sec;
    this.st = { kind: 'dodge', start: now, hitAt: now, hitEnd, end: hitEnd + DODGE.recover, a };
    this.guard = null;
    this.h.began(this.st, null, 0);
  }

  // ---------------------------------------------------------------- guard

  pressGuard(): void {
    this.guardHeld = true;
    this.update();
  }

  releaseGuard(): void {
    if (!this.guardHeld) return;
    this.guardHeld = false;
    const now = nowSec();
    if (this.st.kind === 'guard') {
      // A parry that met nothing leaves the player open for a moment.
      this.st = this.guard?.parry && !this.parryUsed ? { kind: 'stagger', start: now, hitAt: now, hitEnd: now, end: now + GUARD.whiffSec } : { ...IDLE };
    } else if (!this.aiming) return;
    this.guard = null;
    this.aiming = false;
    this.h.send({ t: 'guard', on: false });
  }

  /** The own guard stopped or parried a hit (fx from the server). */
  guarded(parry: boolean): void {
    this.parryUsed = true;
    if (parry) this.riposteUntil = nowSec() + PARRY.riposteSec;
  }

  // ---------------------------------------------------------------- the rest

  /** Runs `cast` now, or as soon as the current action lets it (BUFFER_SEC). */
  cast(run: () => void): void {
    if (this.ready('cast')) run();
    else this.queue('cast', run);
  }
  /** A cast was sent. */
  casting(sec: number): void {
    const now = nowSec();
    this.st = { kind: 'cast', start: now, hitAt: now, hitEnd: now, end: now + Math.max(CAST_LOCK_SEC, sec) };
    this.readyAt = Math.max(this.readyAt, now + this.h.cooldown() + LATE);
    this.guard = null;
  }
  /** One gathering stroke of `sec` seconds; false = busy. */
  gather(sec: number): boolean {
    const now = nowSec();
    if (!canStart(this.st, 'gather', now) || this.attackHeld || this.guardHeld) return false;
    this.st = { kind: 'gather', start: now, hitAt: now, hitEnd: now, end: now + sec + LATE };
    return true;
  }

  /** Every frame. */
  update(now = nowSec()): void {
    const key = this.h.heldKey();
    if (key !== this.held) {
      this.held = key;
      this.next = 0;
      this.aiming = false;
      this.guard = null;
      if (this.st.kind === 'charge' || this.st.kind === 'guard') this.st = { ...IDLE };
      if (this.buf?.kind === 'attack') this.buf = null;
    }
    if (this.st.kind !== 'idle' && now >= this.st.end) this.st = { ...IDLE };
    if (this.buf) {
      if (now > this.buf.until) this.buf = null;
      else if (this.ready(this.buf.kind, now)) {
        const run = this.buf.run;
        this.buf = null;
        run();
      }
    }
    if (this.attackHeld && this.st.kind !== 'charge' && !this.buf && now >= this.readyAt && !this.guardHeldNow()) {
      if (this.set.auto) {
        if (this.ready('attack', now)) this.swing(false, 0);
      } else if (this.chargeSec > 0 && canStart(this.st, 'charge', now)) {
        this.h.send({ t: 'charge', on: true });
        this.st = { kind: 'charge', start: now, hitAt: now, hitEnd: now, end: Infinity };
        this.chargeFrom = now;
        this.wasCharged = false;
      }
    }
    if (this.guardHeld && !this.aiming && this.st.kind !== 'guard') {
      const def = this.guardDef;
      if (def?.kind === 'aim') {
        this.aiming = true;
        this.h.send({ t: 'guard', on: true, a: this.h.aim() });
      } else if (def && canStart(this.st, 'guard', now)) {
        this.h.send({ t: 'guard', on: true, a: this.h.aim() });
        this.st = { kind: 'guard', start: now, hitAt: now, hitEnd: now, end: Infinity };
        this.guard = def;
        this.parryUsed = false;
        this.h.began(this.st, null, 0);
      }
    }
  }

  private guardHeldNow(): boolean {
    return this.st.kind === 'guard';
  }

  /** True once per charge, when it becomes full. */
  justCharged(now = nowSec()): boolean {
    if (this.wasCharged || this.charge(now) < 1) return false;
    this.wasCharged = true;
    return true;
  }

  /** The server's view of the own action, with every snapshot. */
  onServer(act: SelfAct | undefined): void {
    const now = nowSec();
    this.riposteUntil = act?.riposte ? now + act.riposte : now - this.st.start < HOLD_CHECK_SEC ? this.riposteUntil : -1e9;
    if (now - this.dodgeAt > HOLD_CHECK_SEC && act?.chain === undefined) this.dodges = 0;
    if (act?.k === 'stagger' && act.left > 0.05 && this.st.kind !== 'stagger') {
      this.st = { kind: 'stagger', start: now, hitAt: now, hitEnd: now, end: now + act.left };
      this.guard = null;
      this.buf = null;
      this.h.began(this.st, null, 0);
    } else if ((this.st.kind === 'guard' || this.st.kind === 'charge') && now - this.st.start > HOLD_CHECK_SEC && act?.k !== this.st.kind) {
      this.st = { ...IDLE }; // refused or dropped there: update() asks again while the button is down
    }
  }
}

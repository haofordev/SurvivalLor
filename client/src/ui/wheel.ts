/**
 * The awakening wheels (rules and physics: shared/wheel.ts; server: server/src/spin.ts). The player spins them: press and
 * hold the wheel (or the button, or Space) to charge, release to spin; the slice under the pointer when it stops is the
 * result. First the class rank (slices exactly as wide as their odds), then the talent. Full-screen over the game.
 *
 * - waiting: C2S awaken sent, no answer yet (deps.failed after WAIT_MS);
 * - ready / holding: the disc turns slowly, the power bar runs while held;
 * - spinning: the disc runs on from where it is; S2C wheel brings the server's start and speed, the small difference (network
 *   delay) fades out during the first second, so it stops exactly where the server says;
 * - landed: the rank is known, the talent wheel comes next;
 * - revealed: rank and talent; "Nhận" sends C2S wheelSeen.
 * The strip under the wheel is a magnifier of the rim at the pointer: SSS is 0.18 degrees wide.
 */
import {
  CLASSES,
  RANK_EFFECTS,
  RANK_SLICES,
  TALENTS,
  TALENT_BRANCHES,
  TALENT_SLICES,
  TIERS,
  TIER_IDS,
  WHEEL_ODDS,
  idleAngle,
  rankTrait,
  spinAngle,
  spinPower,
  spinSpeed,
  spinTime,
  talentRank,
} from '../../../shared/index';
import type { ClassId, SpinStage, TalentId, Tier } from '../../../shared/index';
import { el } from '../util/dom';
import { paintTier, rankEmblem, tierBadge } from './tier';
import { toast } from './toast';

export interface WheelDeps {
  /** C2S spin. */
  send(act: 'open' | 'hold' | 'release' | 'close'): void;
  /** The reveal was acknowledged (C2S wheelSeen); the overlay is closed. */
  seen(): void;
  /** "Để sau" (or the protected time ran out): the overlay is closed, the spin stays available. */
  later(): void;
  /** No answer after C2S awaken (refused, lag); the overlay is closed. */
  failed(): void;
  /** The current class (its line decides the rank traits shown in the reveal). */
  getLine(): readonly ClassId[];
}

export interface WheelResult {
  talent: TalentId;
  tier: Tier;
}

/** S2C wheel. */
export interface SpinResult {
  stage: SpinStage;
  start: number;
  speed: number;
  tier: Tier;
  talent?: TalentId;
}

type WheelState = 'closed' | 'waiting' | 'ready' | 'holding' | 'spinning' | 'landed' | 'revealed';

const WAIT_MS = 8000;
/** The client's own guess of the angle fades into the server's over this time. */
const SETTLE_MS = 900;
/** Slices narrower than this (degrees) get their label outside the disc. */
const NARROW = 12;
/** Degrees shown by the magnifier, per stage. */
const LENS_DEG = { rank: 12, talent: 30 } as const;
const LENS_W = 300;
const LENS_H = 40;

const BRANCH_COLORS: Record<string, string> = {
  combat: '#b8453a',
  gather: '#8a6a35',
  loot: '#c79a2e',
  survival: '#b3497f',
  craft: '#5f7f96',
  explore: '#3f8f8a',
  farm: '#5b9a45',
  trade: '#7a5bb5',
  build: '#a8683d',
};

const oddsText = (v: number) => `${String(v).replace('.', ',')}%`;
const norm180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** #rrggbb times f. */
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f)).join(', ')})`;
}

interface View {
  from: number;
  to: number;
  color: string;
  label: string;
  /** Shown in the live line. */
  name: string;
}

const RANK_VIEW: View[] = RANK_SLICES.map((s) => ({ from: s.from, to: s.to, color: TIERS[s.id].color, label: s.id, name: `Bậc ${s.id}` }));
const TALENT_VIEW: View[] = TALENT_SLICES.map((s, i) => {
  const d = TALENTS[s.id];
  return { from: s.from, to: s.to, color: shade(BRANCH_COLORS[d.branch] ?? '#777777', i % 2 ? 1 : 0.78), label: d.icon, name: `${d.icon} ${d.name}` };
});

export class TalentWheel {
  readonly root: HTMLElement;
  private state: WheelState = 'closed';
  private stage: SpinStage = 'rank';
  private readonly title = el('div', { class: 'cp-title' });
  private readonly sub = el('div', { class: 'cp-sub' });
  private readonly disc = el('div', { class: 'wheel-disc' });
  private readonly wrap: HTMLElement;
  private readonly lens = el('canvas', { class: 'wheel-lens' });
  private readonly live = el('div', { class: 'wheel-reel' });
  private readonly powerFill = el('i', {});
  private readonly power: HTMLElement;
  private readonly side = el('div', { class: 'wheel-side' });
  private readonly reveal = el('div', { class: 'wheel-reveal hidden' });
  private readonly spinBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly okBtn: HTMLButtonElement;
  private readonly laterBtn: HTMLButtonElement;
  private result: WheelResult | null = null;
  private rankTier: Tier | null = null;
  private raf = 0;
  private waitTimer = 0;
  private rot = 0;
  private openAt = 0;
  private holdAt = 0;
  private releaseAt = 0;
  /** The running spin: the client's guess until the server's answer (sure). */
  private run = { start: 0, speed: 0, offset: 0, since: 0, sure: false };
  private pending: SpinResult | null = null;

  constructor(private readonly deps: WheelDeps) {
    this.lens.width = LENS_W * 2;
    this.lens.height = LENS_H * 2;
    this.wrap = el('div', { class: 'wheel-wrap' }, [el('div', { class: 'wheel-pointer', text: '▼' }), this.disc]);
    this.power = el('div', { class: 'wheel-power', title: 'Lực quay' }, [this.powerFill]);
    this.spinBtn = el('button', { class: 'btn btn-primary btn-big wheel-spin', type: 'button' });
    this.nextBtn = el('button', { class: 'btn btn-primary btn-big hidden', type: 'button', text: '🎡 Tiếp: quay thiên phú', onclick: () => this.openStage('talent', this.rankTier) });
    this.okBtn = el('button', { class: 'btn btn-primary btn-big hidden', type: 'button', text: '✔ Nhận', onclick: () => this.accept() });
    this.laterBtn = el('button', { class: 'btn', type: 'button', text: 'Để sau', onclick: () => this.later() });
    for (const n of [this.wrap, this.spinBtn]) {
      n.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.press();
      });
      n.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.root = el('div', { class: 'class-picker wheel-overlay hidden' }, [
      el('div', { class: 'cp-frame wheel-frame' }, [
        el('div', { class: 'cp-head' }, [this.title, this.sub]),
        el('div', { class: 'wheel-body' }, [
          el('div', { class: 'wheel-left' }, [this.wrap, this.lens, this.live, this.power]),
          el('div', { class: 'wheel-right' }, [this.side, this.reveal, el('div', { class: 'wheel-actions' }, [this.spinBtn, this.nextBtn, this.okBtn, this.laterBtn])]),
        ]),
      ]),
    ]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return this.state !== 'closed';
  }

  /** Waiting for the server after C2S awaken. */
  get waiting(): boolean {
    return this.state === 'waiting';
  }

  /** Nothing is spinning: the overlay may be closed without hiding a result. */
  get idle(): boolean {
    return this.state === 'ready' || this.state === 'holding' || this.state === 'landed';
  }

  /** Right after C2S awaken: until SelfState.spin arrives (openStage). */
  showWaiting(className: string): void {
    this.reset();
    this.show('rank', null);
    this.state = 'waiting';
    this.sub.textContent = `✨ Thức tỉnh thành ${className}…`;
    this.buttons();
    this.waitTimer = window.setTimeout(() => {
      if (this.state !== 'waiting') return;
      this.hide();
      this.deps.failed();
    }, WAIT_MS);
  }

  /** The player can spin wheel `stage` now; `tier` = the rank already spun. */
  openStage(stage: SpinStage, tier: Tier | null): void {
    this.reset();
    this.rankTier = tier;
    this.show(stage, tier);
    this.state = 'ready';
    this.openAt = performance.now();
    this.sub.textContent = 'Nhấn giữ vòng quay (hoặc phím Cách) để lấy lực, thả ra để quay';
    this.buttons();
    this.deps.send('open');
    this.loop();
  }

  /** S2C wheel. */
  onSpin(r: SpinResult): void {
    if (this.state !== 'spinning' || r.stage !== this.stage || this.run.sure) return;
    window.clearTimeout(this.waitTimer);
    const now = performance.now();
    const t = (now - this.releaseAt) / 1000;
    this.pending = r;
    this.run = { start: r.start, speed: r.speed, offset: norm180(this.rot - spinAngle(r.start, r.speed, t)), since: now, sure: true };
  }

  /** A finished result that was not acknowledged (reconnect, old save): shown at once. */
  showResult(r: WheelResult): void {
    this.reset();
    this.show('talent', r.tier);
    this.result = r;
    const s = TALENT_SLICES.find((x) => x.id === r.talent);
    this.turn(s ? -(s.from + s.to) / 2 : 0);
    this.showReveal();
  }

  /** Space from the game's key handler; letting go is caught here. */
  pressKey(): void {
    this.press();
  }

  hide(): void {
    this.reset();
    this.root.classList.add('hidden');
  }

  later(): void {
    if (!this.idle) return;
    this.deps.send('close');
    this.hide();
    this.deps.later();
  }

  // ---------------------------------------------------------------- internals

  private get views(): View[] {
    return this.stage === 'rank' ? RANK_VIEW : TALENT_VIEW;
  }

  private show(stage: SpinStage, tier: Tier | null): void {
    this.stage = stage;
    this.root.classList.remove('hidden');
    this.title.textContent = stage === 'rank' ? '🎡 Quay bậc lớp' : '🎡 Quay thiên phú';
    const views = this.views;
    this.disc.style.background = `conic-gradient(from 0deg, ${views.map((v) => `${v.color} ${v.from}deg ${v.to}deg`).join(', ')})`;
    this.disc.classList.toggle('talents', stage === 'talent');
    this.disc.replaceChildren(
      ...views.map((v) => {
        const mid = (v.from + v.to) / 2;
        const out = stage === 'rank' && v.to - v.from < NARROW;
        const lab = el('span', { class: `wheel-label${out ? ' out' : ''}`, text: v.label });
        lab.style.transform = `rotate(${mid}deg) translateY(var(${out ? '--wheel-out-y' : '--wheel-label-y'}))`;
        if (out) lab.style.color = v.color;
        return lab;
      }),
      el('span', { class: 'wheel-hub', text: '🎡' }),
    );
    this.side.replaceChildren(...(stage === 'rank' ? this.rankSide() : this.talentSide(tier)));
    this.turn(0);
  }

  private rankSide(): HTMLElement[] {
    const rows = TIER_IDS.slice()
      .reverse()
      .map((t) => {
        const row = el('div', { class: 'wheel-odds-row' }, [tierBadge(t), el('span', { text: TIERS[t].name }), el('b', { text: oddsText(WHEEL_ODDS[t]) })]);
        paintTier(row, t);
        return row;
      });
    return [
      el('div', { class: 'cc-section wheel-h', text: 'Độ rộng mỗi ô đúng bằng tỉ lệ' }),
      el('div', { class: 'wheel-odds' }, rows),
      el('div', {
        class: 'muted wheel-note',
        text: 'Vòng dừng ở ô nào thì được bậc đó, tùy lực và lúc bạn thả tay. Đây là bậc lớp, giữ mãi kể cả khi tiến hóa. Sau đó bạn quay thêm một vòng để nhận thiên phú ở đúng bậc này. Mỗi nhân vật quay một lần.',
      }),
    ];
  }

  private talentSide(tier: Tier | null): HTMLElement[] {
    return [
      ...(tier ? [el('div', { class: 'wheel-rank-now' }, [rankEmblem(tier), el('span', { text: `Bậc lớp ${tier}: thiên phú quay được cũng ở bậc ${tier}` })])] : []),
      el('div', { class: 'cc-section wheel-h', text: `${TALENT_SLICES.length} thiên phú, các ô rộng bằng nhau` }),
      el(
        'div',
        { class: 'wheel-odds' },
        TALENT_BRANCHES.map((b) => {
          const row = el('div', { class: 'wheel-odds-row' }, [el('span', { text: `${b.icon} ${b.name}` }), el('b', { text: `${TALENT_SLICES.filter((s) => TALENTS[s.id].branch === b.id).length} ô` })]);
          row.style.setProperty('--tier-color', BRANCH_COLORS[b.id] ?? '#777777');
          return row;
        }),
      ),
    ];
  }

  private buttons(): void {
    const st = this.state;
    const spin = st === 'ready' || st === 'holding';
    this.spinBtn.classList.toggle('hidden', !spin);
    this.spinBtn.textContent = st === 'holding' ? '💪 Thả ra để quay!' : '🎡 Nhấn giữ rồi thả';
    this.nextBtn.classList.toggle('hidden', st !== 'landed');
    this.okBtn.classList.toggle('hidden', st !== 'revealed');
    this.laterBtn.classList.toggle('hidden', st !== 'ready' && st !== 'landed');
    this.wrap.classList.toggle('can-spin', spin);
    this.power.classList.toggle('off', !spin);
  }

  private readonly onUp = (): void => this.release();
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') this.release();
  };

  private press(): void {
    if (this.state !== 'ready') return;
    this.state = 'holding';
    this.holdAt = performance.now();
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('blur', this.onUp);
    window.addEventListener('keyup', this.onKeyUp);
    this.deps.send('hold');
    this.buttons();
  }

  private dropUp(): void {
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('blur', this.onUp);
    window.removeEventListener('keyup', this.onKeyUp);
  }

  private release(): void {
    if (this.state !== 'holding') return;
    this.dropUp();
    this.deps.send('release');
    const now = performance.now();
    this.state = 'spinning';
    this.releaseAt = now;
    this.run = { start: this.rot, speed: spinSpeed(now - this.holdAt), offset: 0, since: now, sure: false };
    this.sub.textContent = 'Đang quay…';
    this.buttons();
    this.waitTimer = window.setTimeout(() => {
      if (this.state !== 'spinning' || this.run.sure) return;
      // Whatever the server has decides what comes next (Game.syncWheel).
      toast('Chưa nhận được kết quả từ máy chủ', 'error');
      this.hide();
    }, WAIT_MS);
  }

  private loop(): void {
    cancelAnimationFrame(this.raf);
    const step = () => {
      const now = performance.now();
      if (this.state === 'ready' || this.state === 'holding') {
        this.turn(idleAngle(now - this.openAt));
        this.powerFill.style.width = `${this.state === 'holding' ? spinPower(now - this.holdAt) * 100 : 0}%`;
      } else if (this.state === 'spinning') {
        const r = this.run;
        const t = (now - this.releaseAt) / 1000;
        const k = Math.max(0, 1 - (now - r.since) / SETTLE_MS);
        this.turn(spinAngle(r.start, r.speed, t) + r.offset * k * k * (3 - 2 * k));
        if (r.sure && k === 0 && t >= spinTime(r.speed)) {
          this.landed();
          return;
        }
      } else return;
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /** The disc stands still. */
  private landed(): void {
    const r = this.pending;
    if (!r) return;
    this.live.classList.add('landed');
    if (r.stage === 'talent' && r.talent) {
      this.result = { talent: r.talent, tier: r.tier };
      this.showReveal();
      return;
    }
    this.rankTier = r.tier;
    this.state = 'landed';
    this.sub.textContent = 'Còn một vòng nữa: quay thiên phú';
    this.reveal.replaceChildren(
      el('div', { class: 'wheel-rank' }, [
        rankEmblem(r.tier, 'big'),
        el('div', {}, [el('div', { class: 'wheel-rank-title', text: `Bậc lớp ${r.tier}` }), el('div', { class: 'wheel-reveal-desc', text: 'Thiên phú quay được cũng ở bậc này.' })]),
      ]),
    );
    paintTier(this.reveal, r.tier);
    this.reveal.classList.remove('hidden');
    this.reveal.classList.toggle('glow', !!TIERS[r.tier].glow);
    this.buttons();
    this.nextBtn.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }

  private turn(rot: number): void {
    this.rot = rot;
    this.disc.style.transform = `rotate(${rot}deg)`;
    const a = ((-rot % 360) + 360) % 360;
    const at = this.views.find((v) => a >= v.from && a < v.to);
    if (at && this.live.textContent !== at.name) this.live.textContent = at.name;
    this.drawLens(a);
  }

  /** The rim around the pointer (disc angle `mid`), enlarged. */
  private drawLens(mid: number): void {
    const g = this.lens.getContext('2d');
    if (!g) return;
    const w = this.lens.width;
    const h = this.lens.height;
    const px = w / LENS_DEG[this.stage];
    g.font = '900 36px system-ui, "Segoe UI Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    for (const v of this.views) {
      for (const turn of [-360, 0, 360]) {
        // Larger disc angles are to the right of the pointer.
        const x0 = w / 2 + (v.from + turn - mid) * px;
        const x1 = w / 2 + (v.to + turn - mid) * px;
        if (x1 <= 0 || x0 >= w) continue;
        g.fillStyle = v.color;
        g.fillRect(x0, 0, x1 - x0, h);
        const a = Math.max(0, x0);
        const b = Math.min(w, x1);
        if (b - a < 40) continue;
        g.strokeText(v.label, (a + b) / 2, h / 2);
        g.fillStyle = '#fff';
        g.fillText(v.label, (a + b) / 2, h / 2);
      }
    }
    g.fillStyle = '#fff3c4';
    g.fillRect(w / 2 - 1.5, 0, 3, h);
  }

  private showReveal(): void {
    const r = this.result;
    if (!r) return;
    this.state = 'revealed';
    const d = TALENTS[r.talent];
    const t = TIERS[r.tier];
    const line = this.deps.getLine();
    const cls = line.length ? CLASSES[line[line.length - 1]] : null;
    const e = RANK_EFFECTS[r.tier];
    const traits = rankTrait(line, r.tier);
    const gives = [
      e.attr ? `+${e.attr} điểm chỉ số chính` : '',
      e.passive > 1 ? `nội tại mạnh hơn ${Math.round((e.passive - 1) * 100)}%` : '',
      `kỹ năng tới cấp ${e.skillMax}`,
      e.mastery > 1 ? `thông thạo nhanh hơn ${Math.round((e.mastery - 1) * 100)}%` : '',
    ].filter(Boolean);
    this.sub.textContent = cls ? `Bạn đã thức tỉnh thành ${cls.icon} ${cls.name}` : 'Bạn nhận được';
    this.reveal.replaceChildren(
      el('div', { class: 'wheel-rank' }, [
        rankEmblem(r.tier, 'big'),
        el('div', {}, [
          el('div', { class: 'wheel-rank-title', text: `Bậc lớp ${r.tier}` }),
          el('div', { class: 'wheel-reveal-desc', text: gives.join(' · ') }),
          ...traits.map((x) => el('div', { class: 'wheel-rank-trait', text: `${x.icon} ${x.name}: ${x.desc}` })),
        ]),
      ]),
      el('div', { class: 'wheel-talent' }, [
        el('span', { class: 'wheel-reveal-icon', text: d?.icon ?? '⭐' }),
        el('div', {}, [
          el('div', { class: 'wheel-reveal-name' }, [el('span', { text: `Thiên phú ${d?.name ?? r.talent} ` }), tierBadge(r.tier)]),
          el('div', { class: 'wheel-reveal-desc', text: d ? `Mỗi cấp: ${d.desc} · ${t.name} = ${talentRank(r.tier)} cấp` : '' }),
        ]),
      ]),
    );
    paintTier(this.reveal, r.tier);
    this.reveal.classList.remove('hidden');
    this.reveal.classList.toggle('glow', !!t.glow);
    this.side.replaceChildren();
    this.buttons();
    // Phones: the result is below the wheel.
    this.okBtn.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }

  private accept(): void {
    if (this.state !== 'revealed') return;
    this.hide();
    this.deps.seen();
  }

  private reset(): void {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.waitTimer);
    this.dropUp();
    this.state = 'closed';
    this.result = null;
    this.pending = null;
    this.powerFill.style.width = '0%';
    this.live.classList.remove('landed');
    this.reveal.classList.add('hidden');
    this.reveal.replaceChildren();
  }
}

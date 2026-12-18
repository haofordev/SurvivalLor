/**
 * Talent Wheel (Vòng quay thiên phú, 2026-12-18; shared/progression.ts rollWheel, shared/tiers.ts WHEEL_ODDS).
 * Every character spins exactly once; the SERVER rolls (C2S wheelSpin → S2C wheel, after saving). Full-screen over
 * the game like the class picker:
 * - idle: the wheel (8 tier slices), the odds table, "🎡 Quay" and "Để sau" (reopen from the talent panel T);
 * - waiting: fast idle spin until the result arrives (S2C wheel, or a snapshot whose SelfState.wheel is set);
 * - spinning: the wheel decelerates onto the rolled tier while a reel cycles talent names;
 * - revealed: the talent and its tier, colored and glowing for high tiers; "Nhận" sends C2S wheelSeen.
 * A reconnect with wheel set and wheelSeen false shows the spin onto the saved result again (Game.syncWheel).
 */
import { TALENTS, TALENT_ORDER, TIERS, TIER_IDS, WHEEL_ODDS, talentRank } from '../../../shared/index';
import type { TalentId, Tier } from '../../../shared/index';
import { el } from '../util/dom';
import { paintTier, tierBadge } from './tier';

export interface WheelDeps {
  spin(): void;
  /** The reveal was acknowledged (C2S wheelSeen); the overlay is closed. */
  seen(): void;
  /** "Để sau": closed before spinning. */
  later(): void;
}

export interface WheelResult {
  talent: TalentId;
  tier: Tier;
}

type WheelState = 'idle' | 'waiting' | 'spinning' | 'revealed';

const SLICE = 360 / TIER_IDS.length;
const SPIN_MS = 4200;

const oddsText = (v: number) => `${String(v).replace('.', ',')}%`;

export class TalentWheel {
  readonly root: HTMLElement;
  private state: WheelState = 'idle';
  private readonly disc = el('div', { class: 'wheel-disc' });
  private readonly spinner = el('div', { class: 'wheel-spinner' });
  private readonly reel = el('div', { class: 'wheel-reel' });
  private readonly reveal = el('div', { class: 'wheel-reveal hidden' });
  private readonly spinBtn: HTMLButtonElement;
  private readonly laterBtn: HTMLButtonElement;
  private readonly okBtn: HTMLButtonElement;
  private readonly sub = el('div', { class: 'cp-sub' });
  private result: WheelResult | null = null;
  private reelTimer = 0;
  private doneTimer = 0;
  private waitTimer = 0;

  constructor(private readonly deps: WheelDeps) {
    // 8 equal slices (the odds are in the table: SSS 0,1% would be invisible), F at the top going clockwise.
    const stops = TIER_IDS.map((t, i) => `${TIERS[t].color} ${i * SLICE}deg ${(i + 1) * SLICE}deg`).join(', ');
    this.disc.style.background = `conic-gradient(from 0deg, ${stops})`;
    TIER_IDS.forEach((t, i) => {
      const lab = el('span', { class: 'wheel-label', text: t });
      lab.style.transform = `rotate(${i * SLICE + SLICE / 2}deg) translateY(-118px) rotate(${-(i * SLICE + SLICE / 2)}deg)`;
      this.disc.append(lab);
    });
    this.disc.append(el('span', { class: 'wheel-hub', text: '🎡' }));
    this.spinner.append(this.disc);

    const odds = el(
      'div',
      { class: 'wheel-odds' },
      TIER_IDS.slice()
        .reverse()
        .map((t) => {
          const row = el('div', { class: 'wheel-odds-row' }, [tierBadge(t), el('span', { text: TIERS[t].name }), el('b', { text: oddsText(WHEEL_ODDS[t]) })]);
          paintTier(row, t);
          return row;
        }),
    );

    this.spinBtn = el('button', { class: 'btn btn-primary btn-big wheel-spin-btn', text: '🎡 Quay', onclick: () => this.onSpin() });
    this.laterBtn = el('button', { class: 'btn btn-ghost btn-small', text: 'Để sau (mở lại ở bảng Thiên phú, phím T)', onclick: () => this.close(false) });
    this.okBtn = el('button', { class: 'btn btn-primary btn-big hidden', text: '✔ Nhận thiên phú', onclick: () => this.close(true) });

    this.root = el('div', { class: 'class-picker wheel-overlay hidden' }, [
      el('div', { class: 'cp-frame wheel-frame' }, [
        el('div', { class: 'cp-head' }, [el('div', { class: 'cp-title', text: '🎡 Vòng quay thiên phú' }), this.sub]),
        el('div', { class: 'wheel-body' }, [
          el('div', { class: 'wheel-left' }, [el('div', { class: 'wheel-wrap' }, [el('div', { class: 'wheel-pointer', text: '▼' }), this.spinner]), this.reel]),
          el('div', { class: 'wheel-right' }, [
            el('div', { class: 'cc-section wheel-h', text: 'Tỉ lệ' }),
            odds,
            el('div', {
              class: 'muted wheel-note',
              text: `Ra ngẫu nhiên một thiên phú (trong ${TALENT_ORDER.filter((id) => TALENTS[id].enabled !== false).length} loại, 9 nhánh) ở một bậc. Bậc càng cao hiệu ứng càng mạnh (F = 1 … SSS = 8 cấp). Đây là bậc gốc: tẩy thiên phú không mất. Mỗi nhân vật quay một lần.`,
            }),
            this.reveal,
            el('div', { class: 'wheel-actions' }, [this.spinBtn, this.okBtn, this.laterBtn]),
          ]),
        ]),
      ]),
    ]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** Waiting for the server's result after "Quay". */
  get waiting(): boolean {
    return this.isOpen && this.state === 'waiting';
  }

  /** Before spinning ("Để sau" / Esc may close). */
  get idle(): boolean {
    return this.isOpen && this.state === 'idle';
  }

  /** Opens in the idle state (not spun yet). */
  showSpin(): void {
    this.reset();
    this.sub.textContent = 'Mỗi nhân vật được quay một lần. Chúc may mắn!';
    this.root.classList.remove('hidden');
  }

  /** The rolled result (S2C wheel, or a saved result not seen yet): spins onto it, then reveals. */
  onResult(r: WheelResult): void {
    if (this.state === 'spinning' || this.state === 'revealed') return;
    if (!this.isOpen) {
      this.reset();
      this.root.classList.remove('hidden');
    }
    window.clearTimeout(this.waitTimer);
    this.result = r;
    this.state = 'spinning';
    this.sub.textContent = 'Đang quay…';
    this.spinBtn.classList.add('hidden');
    this.laterBtn.classList.add('hidden');
    this.spinner.classList.remove('idle-spin');
    const i = TIER_IDS.indexOf(r.tier);
    const jitter = (Math.random() - 0.5) * SLICE * 0.6;
    const final = 360 * 7 - (i * SLICE + SLICE / 2) + jitter;
    this.disc.style.transition = 'none';
    this.disc.style.transform = 'rotate(0deg)';
    void this.disc.offsetWidth;
    this.disc.style.transition = `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.72, 0.12, 1)`;
    this.disc.style.transform = `rotate(${final}deg)`;
    this.runReel(r.talent);
    this.doneTimer = window.setTimeout(() => this.showReveal(), SPIN_MS + 150);
  }

  hide(): void {
    this.reset();
    this.root.classList.add('hidden');
  }

  // ---------------------------------------------------------------- internals

  private onSpin(): void {
    if (this.state !== 'idle') return;
    this.state = 'waiting';
    this.sub.textContent = 'Đang quay…';
    this.spinBtn.disabled = true;
    this.laterBtn.classList.add('hidden');
    this.spinner.classList.add('idle-spin');
    this.runReel(null);
    this.deps.spin();
    // No answer (old server, refused): back to idle after a while.
    this.waitTimer = window.setTimeout(() => {
      if (this.state === 'waiting') {
        this.reset();
        this.sub.textContent = 'Máy chủ chưa trả lời. Thử lại sau.';
      }
    }, 8000);
  }

  /** Cycles talent names in the reel, slowing down; lands on `final` near the end of the spin. */
  private runReel(final: TalentId | null): void {
    window.clearTimeout(this.reelTimer);
    const pool = TALENT_ORDER.filter((id) => TALENTS[id].enabled !== false);
    const start = performance.now();
    let k = Math.floor(Math.random() * pool.length);
    const step = () => {
      const t = performance.now() - start;
      if (final && t >= SPIN_MS - 300) {
        const d = TALENTS[final];
        this.reel.textContent = `${d.icon} ${d.name}`;
        this.reel.classList.add('landed');
        return;
      }
      const d = TALENTS[pool[k++ % pool.length]];
      this.reel.textContent = `${d.icon} ${d.name}`;
      const f = final ? Math.min(1, t / SPIN_MS) : 0;
      this.reelTimer = window.setTimeout(step, 60 + 340 * f * f);
    };
    this.reel.classList.remove('landed');
    step();
  }

  private showReveal(): void {
    const r = this.result;
    if (!r) return;
    this.state = 'revealed';
    const d = TALENTS[r.talent];
    const t = TIERS[r.tier];
    this.sub.textContent = 'Bạn nhận được';
    this.reveal.replaceChildren(
      el('div', { class: 'wheel-reveal-icon', text: d?.icon ?? '⭐' }),
      el('div', { class: 'wheel-reveal-name', text: d?.name ?? r.talent }),
      tierBadge(r.tier, 'big'),
      el('div', { class: 'wheel-reveal-desc', text: d ? `Mỗi cấp: ${d.desc} · ${t.name} = ${talentRank(r.tier)} cấp` : '' }),
    );
    paintTier(this.reveal, r.tier);
    this.reveal.classList.remove('hidden');
    this.reveal.classList.toggle('glow', !!t.glow);
    this.okBtn.classList.remove('hidden');
  }

  private close(seen: boolean): void {
    if (seen && this.state !== 'revealed') return;
    if (!seen && this.state !== 'idle') return;
    this.hide();
    if (seen) this.deps.seen();
    else this.deps.later();
  }

  private reset(): void {
    window.clearTimeout(this.reelTimer);
    window.clearTimeout(this.doneTimer);
    window.clearTimeout(this.waitTimer);
    this.state = 'idle';
    this.result = null;
    this.spinner.classList.remove('idle-spin');
    this.disc.style.transition = 'none';
    this.disc.style.transform = 'rotate(0deg)';
    this.reel.textContent = '❔ ???';
    this.reel.classList.remove('landed');
    this.reveal.classList.add('hidden');
    this.reveal.replaceChildren();
    this.spinBtn.disabled = false;
    this.spinBtn.classList.remove('hidden');
    this.laterBtn.classList.remove('hidden');
    this.okBtn.classList.add('hidden');
  }
}

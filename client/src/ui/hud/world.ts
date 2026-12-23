/**
 * WorldStatusHUD (top-center, HUD redesign 2026-12-22): one small pill "☀️ Ngày 1 · 14:30 · ⛅ 🌙3:12"; a click opens
 * the environment card (countdown, tonight's raid, weather, players online, ping). Under it the warnings strip:
 * alert icons (SelfState.alerts), the zone hazard chip, the settlement alert, the dusk warning (only in the last minute
 * of the day or on a Blood Moon) and the sticky critical warnings (NotificationManager.critical).
 */
import { ALERTS, WEATHERS } from '../../../../shared/index';
import type { AlertId, WeatherKind } from '../../../../shared/index';
import { el } from '../../util/dom';
import { tapTip } from './status';

export interface CountdownView {
  main: string;
  sub: string | null;
  cls: 'day' | 'night' | 'blood';
  /** Seconds left of the day / night. */
  left: number;
  night: boolean;
}

function mmss(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds before dark when the dusk warning shows. */
const DUSK_WARN_SEC = 60;

export class WorldStatusHUD {
  readonly root: HTMLElement;
  /** Warnings strip under the pill (alerts, hazard, settlement, dusk, sticky). */
  readonly warnings: HTMLElement;
  private readonly clock = el('span', { class: 'ws-clock' });
  private readonly weather = el('span', { class: 'ws-weather' });
  private readonly count = el('span', { class: 'ws-count' });
  private readonly pingBad = el('span', { class: 'ws-ping hidden', text: '📶' });
  private readonly pill: HTMLButtonElement;
  private readonly card = el('div', { class: 'hud-card ws-card hidden' });
  private readonly cMain = el('div', { class: 'ws-c-main' });
  private readonly cSub = el('div', { class: 'ws-c-sub' });
  private readonly cWeather = el('div', { class: 'ws-c-line' });
  private readonly cBlood = el('div', { class: 'ws-c-line blood hidden' });
  private readonly cOnline = el('button', { class: 'ws-c-line ws-c-btn', type: 'button' });
  private readonly cPing = el('div', { class: 'ws-c-line' });
  private readonly alertRow = el('span', { class: 'ws-alerts hidden' });
  private readonly dusk = el('div', { class: 'ws-dusk hidden' });
  readonly dangerVignette = el('div', { class: 'danger-vignette hidden' });
  private clockSig = '';
  private countSig = '';
  private weatherSig = '';
  private alertSig = '';
  private weatherKind: WeatherKind = 'clear';
  private weatherLeft = 0;
  private fastNight = false;
  private underground = false;
  private indoors = false;

  constructor(h: { onPlayers(): void }) {
    this.pill = el('button', { class: 'ws-pill', type: 'button', title: 'Thời gian và môi trường (bấm để xem chi tiết)' }, [this.clock, this.weather, this.count, this.pingBad]);
    this.pill.addEventListener('click', (e) => {
      e.stopPropagation();
      this.card.classList.toggle('hidden');
    });
    this.pill.addEventListener('mousedown', (e) => e.stopPropagation());
    this.card.addEventListener('mousedown', (e) => e.stopPropagation());
    this.cOnline.addEventListener('click', () => {
      this.card.classList.add('hidden');
      h.onPlayers();
    });
    this.card.append(this.cMain, this.cSub, this.cBlood, this.cWeather, this.cOnline, this.cPing);
    tapTip(this.weather, () => {
      if (this.underground || this.indoors) return null;
      const w = WEATHERS[this.weatherKind];
      const lines = [w.desc, `Có thể đổi sau ~${mmss(this.weatherLeft)}`];
      if (this.fastNight) lines.push('⏩ Mọi người đều đang ngủ: đêm trôi nhanh');
      return { title: `${w.icon} ${w.name}`, lines };
    });
    this.warnings = el('div', { class: 'ws-warnings' }, [this.alertRow, this.dusk]);
    this.root = el('div', { class: 'ws' }, [this.pill, this.card]);
  }

  setClock(text: string, cls: 'day' | 'night' | 'blood'): void {
    const sig = `${cls}|${text}`;
    if (sig === this.clockSig) return;
    this.clockSig = sig;
    this.clock.textContent = text;
    this.pill.dataset.cls = cls;
  }

  setCountdown(v: CountdownView): void {
    const sig = `${v.cls}|${v.main}|${v.sub}|${Math.ceil(v.left)}`;
    if (sig === this.countSig) return;
    this.countSig = sig;
    this.count.textContent = `${v.night ? '☀️' : '🌙'}${mmss(v.left)}`;
    this.count.title = v.main;
    this.cMain.textContent = v.main;
    this.cSub.textContent = v.sub ?? '';
    this.cSub.classList.toggle('hidden', !v.sub);
    const warn = !v.night && (v.left <= DUSK_WARN_SEC || v.cls === 'blood');
    this.dusk.classList.toggle('hidden', !warn);
    this.dusk.classList.toggle('blood', v.cls === 'blood');
    if (warn) this.dusk.textContent = `${v.cls === 'blood' ? '🩸 Trăng máu' : '🌙 Trời sắp tối'} · ${mmss(v.left)}`;
  }

  setWeather(kind: WeatherKind, left: number, fastNight: boolean, underground: boolean, indoors = false): void {
    this.weatherKind = kind;
    this.weatherLeft = left;
    this.fastNight = fastNight;
    this.underground = underground;
    this.indoors = indoors;
    const sig = `${kind}|${fastNight}|${underground}|${indoors}`;
    if (sig === this.weatherSig) return;
    this.weatherSig = sig;
    const w = WEATHERS[kind];
    this.weather.classList.toggle('hidden', underground || indoors);
    this.weather.textContent = `${w.icon}${fastNight ? '⏩' : ''}`;
    this.weather.dataset.w = kind;
    this.cWeather.textContent = underground ? '⛏️ Dưới lòng đất: không có thời tiết' : `${indoors ? '🏠 Trong nhà, bên ngoài: ' : ''}${w.icon} ${w.name} · ${w.desc}${fastNight ? ' · ⏩ đêm trôi nhanh' : ''}`;
  }

  /** Blood Moon line in the card and the pill tint (null = none). */
  setBlood(text: string | null): void {
    this.cBlood.classList.toggle('hidden', !text);
    this.cBlood.textContent = text ?? '';
    this.pill.classList.toggle('blood', !!text);
  }

  setOnline(n: number): void {
    this.cOnline.textContent = `👥 ${n} người đang online · xem danh sách ([[players]])`;
  }

  setPing(ms: number | null): void {
    const t = ms === null ? '📶 Đang đo độ trễ…' : `📶 Độ trễ ${ms} ms`;
    if (this.cPing.textContent !== t) this.cPing.textContent = t;
    const bad = ms !== null && ms > 200;
    this.pingBad.classList.toggle('hidden', !bad);
    this.pingBad.title = bad ? `Mạng chậm: ${ms} ms` : '';
  }

  /** Alert icons with tooltips; a soft red screen edge while any danger alert is on. */
  setAlerts(ids: readonly AlertId[] | undefined): void {
    const list = (ids ?? []).filter((id) => !!ALERTS[id]);
    const sig = list.join(',');
    if (sig === this.alertSig) return;
    const before = new Set(this.alertSig ? this.alertSig.split(',') : []);
    this.alertSig = sig;
    this.alertRow.classList.toggle('hidden', !list.length);
    this.alertRow.replaceChildren(
      ...list.map((id) => {
        const a = ALERTS[id];
        const e = el('span', { class: `alert-ico${a.danger ? ' danger' : ''}${before.has(id) ? '' : ' new'}`, text: a.icon });
        e.dataset.alert = id;
        tapTip(e, () => ({ title: `${a.icon} ${a.name}`, color: a.danger ? '#ff8a7a' : undefined, lines: [a.desc] }));
        return e;
      }),
    );
    const danger = list.some((id) => ALERTS[id].danger);
    this.dangerVignette.classList.toggle('hidden', !danger);
    this.dangerVignette.classList.toggle('soft', danger);
  }

  closeCard(): void {
    this.card.classList.add('hidden');
  }
}

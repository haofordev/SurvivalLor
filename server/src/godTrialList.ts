/**
 * The 24 trials (texts: shared/trials.ts; engine and Arena: godTrials.ts). Each is a small room with its own rules, none is a plain fight.
 * Numbers sit at the top of each trial. Harm is a fraction of the player's life, so gear neither carries nor ruins a trial.
 */
import type { GodId, TrialMark } from '../../shared/index';
import { sightClear } from './dungeons';
import { prop, type Arena, type Pt, type TrialDef, type TrialPlay } from './godTrials';
import type { Monster } from './monsters';

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const int = (n: number) => Math.floor(Math.random() * n);
const pick = <T>(list: readonly T[]): T => list[int(list.length)]!;
const gap = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Lightning (or a rock) that lands where the player stood; `land` hears where. */
class Strikes {
  private next: number;
  private falling: { x: number; y: number; at: number }[] = [];
  constructor(private readonly a: Arena, private readonly every: number, private readonly warn: number, readonly r: number, private readonly frac: number, private readonly land?: (at: Pt) => void) {
    this.next = 2.5;
  }
  tick(): void {
    const { a } = this;
    if (a.t >= this.next) {
      this.next = a.t + this.every;
      this.falling.push({ x: a.p.x, y: a.p.y, at: a.t + this.warn });
      a.fx('telegraph', a.p.x, a.p.y, { r: this.r, dur: this.warn });
    }
    for (const f of this.falling.filter((q) => q.at <= a.t)) {
      a.fx('burst', f.x, f.y, { r: this.r, skin: 'lightning' });
      this.land?.(f);
      if (a.dist(f) <= this.r) a.hurt(this.frac, true);
    }
    this.falling = this.falling.filter((q) => q.at > a.t);
  }
}

// ---------------------------------------------------------------- Solara

const keepFire: TrialDef = {
  layout: { w: 23, h: 17, floor: 'stone', wall: 'stone', light: 0.25, start: { x: 11.5, y: 11 } },
  play(a) {
    const SEC = 120;
    const fire = { x: 11.5, y: 8.5 };
    let fuel = 0.75;
    let wood = 0;
    let nextShade = 6;
    const piles = [{ x: 2.5, y: 2.5 }, { x: 20.5, y: 2.5 }, { x: 2.5, y: 14.5 }, { x: 20.5, y: 14.5 }].map((o, i) => ({ ...o, id: `w${i}`, back: 0 }));
    const play: TrialPlay = {
      text: '', left: SEC, bar: { v: fuel, label: 'Lửa', band: [0.35, 1] },
      tick(dt) {
        fuel -= dt / 45;
        play.left = SEC - a.t;
        if (a.t >= nextShade) {
          nextShade = a.t + Math.max(4.5, 10 - a.t / 20);
          const e = a.spot([fire], 9, { x0: 1, y0: 1, x1: 21, y1: 15 });
          a.foe('shadow_creature', e.x, e.y, 0.5, 0, true);
        }
        for (const m of a.foes.values()) {
          a.walk(m, fire.x, fire.y, 1.35, dt);
          if (gap(m, fire) > 1) continue;
          a.gone(m);
          fuel -= 0.16;
          a.say('🌑 Một bóng đen nuốt mất một phần lửa', true);
        }
        play.text = wood ? `Đang ôm ${wood} bó củi: đem về chậu lửa` : 'Nhặt củi ở góc phòng, đánh tan bóng đen trước khi chúng tới lửa';
        play.bar = { v: Math.max(0, fuel), label: 'Lửa', band: [0.35, 1] };
        if (fuel <= 0) a.lose('Lửa đã tắt');
        else if (a.t >= SEC) a.win();
      },
      marks: () => [
        { id: 'fire', ...fire, r: 1.1 + fuel, icon: '🔥', look: fuel < 0.35 ? 'bad' : 'hot', bar: Math.max(0, fuel), ...(wood ? { act: 'Tiếp lửa' } : {}) },
        ...piles.map((o): TrialMark => (o.back > a.t ? { id: o.id, x: o.x, y: o.y, icon: '🌿', look: 'off' } : { id: o.id, x: o.x, y: o.y, icon: '🌿', label: 'Củi', ...(wood < 2 ? { act: 'Nhặt củi' } : {}) })),
      ],
      act(id) {
        if (id === 'fire' && wood) {
          fuel = Math.min(1, fuel + 0.22 * wood);
          wood = 0;
          a.fx('burst', fire.x, fire.y, { r: 1.4, skin: 'fire' });
          return;
        }
        const o = piles.find((q) => q.id === id);
        if (!o || wood >= 2 || o.back > a.t) return;
        wood++;
        o.back = a.t + 9;
      },
    };
    return play;
  },
};

const pilgrims: TrialDef = {
  layout: { w: 38, h: 13, floor: 'stone', wall: 'stone', light: 0.15, start: { x: 4, y: 6.5 }, pit: (x, y) => (x === 11 && y < 8) || (x === 19 && y > 4) || (x === 27 && y < 8) },
  play(a) {
    const LIGHT = 4;
    const goal = { x: 34.5, y: 6.5 };
    const folk = [0, 1, 2].map((i) => ({ x: 2.5, y: 5 + i * 1.5, fear: 0, st: 'walk' as 'walk' | 'safe' | 'lost' }));
    const shades = [{ x: 15, y: 9 }, { x: 23, y: 3 }, { x: 31, y: 9 }, { x: 9, y: 2.5 }].map((o) => a.foe('wailing_shade', o.x, o.y, 0.9, 0, true));
    const play: TrialPlay = {
      text: '', left: 150,
      tick(dt) {
        play.left = 150 - a.t;
        for (const f of folk) {
          if (f.st !== 'walk') continue;
          if (gap(f, goal) <= 1.8) {
            f.st = 'safe';
            a.fx('heal_area', f.x, f.y, { r: 1, skin: 'holy' });
            continue;
          }
          const lit = a.dist(f) <= LIGHT;
          f.fear = Math.max(0, Math.min(1, f.fear + (lit ? -dt / 3 : dt / 8)));
          if (lit && a.dist(f) > 1.4) a.walkRound(f, a.p, 2.7, dt);
          if (f.fear >= 1 || (!lit && shades.some((m) => a.foes.has(m.id) && gap(m, f) < 0.8))) {
            f.st = 'lost';
            a.fx('burst', f.x, f.y, { r: 1, skin: 'shadow' });
            a.say('Một người hành hương lạc vào bóng tối', true);
          }
        }
        for (const m of a.foes.values()) {
          if (a.dist(m) < LIGHT + 0.3) {
            const d = a.dist(m) || 1;
            a.walk(m, m.x + ((m.x - a.p.x) / d) * 2, m.y + ((m.y - a.p.y) / d) * 2, 2.4, dt);
            continue;
          }
          const prey = folk.filter((f) => f.st === 'walk').sort((p, q) => gap(p, m) - gap(q, m))[0];
          if (prey) a.walkRound(m, prey, 1.5, dt);
        }
        const safe = folk.filter((f) => f.st === 'safe').length;
        const lost = folk.filter((f) => f.st === 'lost').length;
        play.text = `Dắt họ tới vòng sáng: ${safe} đã tới${lost ? `, ${lost} đã lạc` : ''} (cần 2)`;
        if (lost >= 2) a.lose('Hai người đã lạc trong bóng tối');
        else if (safe >= 2 && safe + lost === 3) a.win();
        else if (a.t >= 150) (safe >= 2 ? a.win() : a.lose('Hết giờ'));
      },
      marks: () => [
        { id: 'goal', ...goal, r: 1.8, icon: '⛩️', look: 'good' },
        { id: 'light', x: a.p.x, y: a.p.y, r: LIGHT },
        ...folk.map((f, i): TrialMark => ({ id: `f${i}`, x: f.x, y: f.y, icon: '🧍', look: f.st === 'safe' ? 'good' : f.st === 'lost' ? 'off' : f.fear > 0.4 ? 'bad' : 'idle', ...(f.st === 'walk' && f.fear > 0 ? { bar: 1 - f.fear } : {}) })),
      ],
    };
    return play;
  },
};

const firstRay: TrialDef = {
  layout: { w: 21, h: 15, floor: 'marble', wall: 'marble', light: 0.35, start: { x: 10.5, y: 12 } },
  play(a) {
    // '\' turns right → down, left → up; '/' turns right → up, left → down. The way: right, down, left, up, left.
    const flip = Math.random() < 0.5;
    const fy = (y: number) => (flip ? 14 - y : y);
    const good = (c: '\\' | '/') => (flip ? (c === '/' ? '\\' : '/') : c);
    const mirrors = [
      { x: 16, y: 3, want: good('\\') }, { x: 16, y: 11, want: good('/') }, { x: 8, y: 11, want: good('\\') }, { x: 8, y: 6, want: good('\\') },
    ].map((m, i) => ({ id: `m${i}`, x: m.x, y: fy(m.y), want: m.want, s: m.want as '\\' | '/' }));
    const lamps = [{ x: 16, y: fy(7) }, { x: 12, y: fy(11) }, { x: 4, y: fy(6) }].map((l) => ({ ...l, lit: false }));
    for (const m of shuffled(mirrors).slice(0, 3)) m.s = m.s === '/' ? '\\' : '/';
    let held = 0;
    let nextShade = 14;
    let shade: { m: Monster; to: (typeof mirrors)[number] } | null = null;
    let beam: [Pt, Pt][] = [];
    const trace = () => {
      beam = [];
      for (const l of lamps) l.lit = false;
      let x = 1;
      let y = fy(3);
      let dx = 1;
      let dy = 0;
      let from = { x: 1, y: y + 0.5 };
      for (let i = 0; i < 90; i++) {
        const c = { x: x + 0.5, y: y + 0.5 };
        const stop = x < 1 || y < 1 || x > 19 || y > 13 || (i > 0 && a.dist(c) < 0.75) || [...a.foes.values()].some((m) => gap(m, c) < 0.6);
        const m = mirrors.find((q) => q.x === x && q.y === y);
        if (stop || m) {
          beam.push([from, c]);
          if (stop) return;
          from = c;
          [dx, dy] = m!.s === '\\' ? [dy, dx] : [-dy, -dx];
        }
        for (const l of lamps) if (l.x === x && l.y === y) l.lit = true;
        x += dx;
        y += dy;
      }
    };
    trace();
    const play: TrialPlay = {
      text: '', left: 110,
      tick(dt) {
        play.left = 110 - a.t;
        if (!shade && a.t >= nextShade) {
          const to = pick(mirrors);
          const e = a.spot([a.p, { x: to.x, y: to.y }], 6);
          shade = { m: a.foe('shadow_creature', e.x, e.y, 0.5, 0, true), to };
        }
        if (shade) {
          const at = { x: shade.to.x + 0.5, y: shade.to.y + 0.5 };
          if (!a.foes.has(shade.m.id)) (shade = null), (nextShade = a.t + 13);
          else {
            a.walk(shade.m, at.x, at.y, 1.5, dt);
            if (gap(shade.m, at) < 0.9) {
              shade.to.s = shade.to.s === '/' ? '\\' : '/';
              a.gone(shade.m);
              a.say('🌑 Bóng đen đã xoay một tấm gương', true);
              shade = null;
              nextShade = a.t + 13;
            }
          }
        }
        trace();
        const lit = lamps.filter((l) => l.lit).length;
        held = lit === 3 ? held + dt : 0;
        play.text = lit === 3 ? 'Giữ nguyên! Đừng đứng chắn tia nắng' : `Xoay gương để tia nắng đi qua cả ba hoa đăng (${lit}/3)`;
        play.bar = { v: Math.min(1, held / 5), label: 'Hoa đăng' };
        if (held >= 5) a.win();
        else if (a.t >= 110) a.lose('Bình minh đã qua');
      },
      marks: () => [
        ...beam.map(([p, q], i): TrialMark => ({ id: `b${i}`, x: p.x, y: p.y, to: q, look: 'hot' })),
        ...mirrors.map((m): TrialMark => ({ id: m.id, x: m.x + 0.5, y: m.y + 0.5, r: 0.55, icon: m.s === '/' ? '↗️' : '↘️', label: 'Gương', act: 'Xoay gương' })),
        ...lamps.map((l, i): TrialMark => ({ id: `l${i}`, x: l.x + 0.5, y: l.y + 0.5, r: 0.6, icon: '🏮', look: l.lit ? 'good' : 'off' })),
      ],
      act(id) {
        const m = mirrors.find((q) => q.id === id);
        if (m) m.s = m.s === '/' ? '\\' : '/';
      },
    };
    return play;
  },
};

// ---------------------------------------------------------------- Thalor

const currentRace: TrialDef = {
  layout: { w: 34, h: 22, floor: 'coral', wall: 'coral', light: 0.6 },
  play(a) {
    const streams = [{ x: 8, y: 6 }, { x: 25, y: 6 }, { x: 8, y: 16 }, { x: 25, y: 16 }].map((o) => ({ ...o, r: 3.6, a: int(8) * (TAU / 8) }));
    const rings: Pt[] = [];
    for (let i = 0; i < 10; i++) rings.push(a.spot([rings[i - 1] ?? a.p], 9));
    let i = 0;
    let left = 0;
    let last = { x: a.p.x, y: a.p.y };
    const arm = () => (left += 4 + (1.25 * gap(i ? rings[i - 1]! : a.p, rings[i]!)) / 3.5);
    left = 3;
    arm();
    const play: TrialPlay = {
      text: '', left,
      tick(dt) {
        left -= dt;
        play.left = left;
        const v = { x: a.p.x - last.x, y: a.p.y - last.y };
        last = { x: a.p.x, y: a.p.y };
        const s = streams.find((q) => a.dist(q) <= q.r);
        const go = Math.hypot(v.x, v.y);
        if (s && go > 0.01) {
          const along = (v.x * Math.cos(s.a) + v.y * Math.sin(s.a)) / go;
          if (along > 0.4) a.status('haste', 0.35);
          else if (along < -0.3) a.status('slow', 0.45);
        }
        if (a.dist(rings[i]!) <= 1.25) {
          a.fx('burst', rings[i]!.x, rings[i]!.y, { r: 1.3, skin: 'ice' });
          i++;
          if (i >= rings.length) return a.win();
          arm();
        }
        play.text = `Vòng nước ${i + 1}/${rings.length}: bơi thuận dòng cho kịp`;
        if (left <= 0) a.lose('Vòng nước đã tan trước khi bạn tới');
      },
      marks: () => [
        ...streams.map((s, k): TrialMark => ({ id: `s${k}`, x: s.x, y: s.y, r: s.r, look: 'cold', to: { x: s.x + Math.cos(s.a) * 2.8, y: s.y + Math.sin(s.a) * 2.8 }, icon: '🌊' })),
        ...rings.slice(i, i + 2).map((o, k): TrialMark => ({ id: `r${i + k}`, ...o, r: 1.25, icon: k ? '⭕' : '🔵', look: k ? 'off' : 'good', label: `${i + k + 1}` })),
      ],
    };
    return play;
  },
};

const tideRhythm: TrialDef = {
  layout: { w: 27, h: 19, floor: 'coral', wall: 'coral', light: 0.65 },
  play(a) {
    const LOW = 9;
    const HIGH = 3;
    const rocks = [{ x: 5, y: 5 }, { x: 21.5, y: 5 }, { x: 13.5, y: 9.5 }, { x: 5, y: 14 }, { x: 21.5, y: 14 }];
    const place = (): Pt => a.spot([...rocks], 3);
    let pearls = [place(), place(), place()];
    let got = 0;
    let hit = false;
    const play: TrialPlay = {
      text: '', left: 120,
      tick() {
        play.left = 120 - a.t;
        const k = a.t % (LOW + HIGH);
        const high = k >= LOW;
        const dry = rocks.some((r) => a.dist(r) <= 1.35);
        if (!high) hit = false;
        else if (!hit) {
          hit = true;
          if (!dry) {
            a.hurt(0.4);
            a.fx('burst', a.p.x, a.p.y, { r: 1.6, skin: 'ice' });
            got = Math.max(0, got - 1);
            a.say('🌊 Triều cuốn bạn đi, mất một viên ngọc', true);
          }
          pearls = [place(), place(), place()];
        }
        if (!high) {
          const n = pearls.length;
          pearls = pearls.filter((o) => a.dist(o) > 0.85);
          got += n - pearls.length;
          if (!pearls.length && k < LOW - 3) pearls = [place(), place()];
        }
        play.text = high ? 'Triều lên: đứng trên đá!' : k > LOW - 2.5 ? `Triều sắp lên: tìm một tảng đá! (${got}/8)` : `Nhặt ngọc trên bãi: ${got}/8`;
        play.bar = { v: high ? 1 : k / LOW, label: high ? 'Triều lên' : 'Triều đang tới', band: [0.72, 1] };
        if (got >= 8) a.win();
        else if (a.t >= 120) a.lose('Biển đã khép lại');
      },
      marks: () => {
        const high = a.t % (LOW + HIGH) >= LOW;
        const warn = a.t % (LOW + HIGH) > LOW - 2.5;
        return [
          ...rocks.map((r, i): TrialMark => ({ id: `r${i}`, ...r, r: 1.35, icon: '⛰️', look: warn ? 'good' : 'idle' })),
          ...(high ? [] : pearls.map((o, i): TrialMark => ({ id: `p${i}`, ...o, icon: '⚪', look: 'cold', r: 0.5 }))),
        ];
      },
    };
    return play;
  },
};

const abyssHeart: TrialDef = {
  layout: { w: 25, h: 19, floor: 'coral', wall: 'stone', light: 0.35 },
  play(a) {
    const MAX = 20;
    const foe = a.foe('deep_raider', 12.5, 5, 7, 0.8, false);
    let air = MAX;
    let bubble: (Pt & { until: number }) | null = null;
    let next = 6;
    const play: TrialPlay = {
      text: 'Hạ kẻ canh giữ. Bọt khí nổi lên thì tới lấy hơi',
      tick(dt) {
        air = Math.max(0, air - dt);
        if (air <= 0) a.hurt(0.09 * dt);
        if (!bubble && a.t >= next) bubble = { ...a.spot([a.p], 5), until: a.t + 6.5 };
        if (bubble && a.dist(bubble) <= 1.2) {
          air = Math.min(MAX, air + 11);
          a.fx('heal_area', bubble.x, bubble.y, { r: 1.2, skin: 'ice' });
          bubble = null;
          next = a.t + 4;
        } else if (bubble && a.t > bubble.until) {
          bubble = null;
          next = a.t + 2;
        }
        play.bar = { v: air / MAX, label: 'Hơi thở', band: [0.3, 1] };
      },
      marks: () => [...(bubble ? [{ id: 'air', x: bubble.x, y: bubble.y, r: 1.2, icon: '💧', look: 'cold' as const, bar: Math.max(0, (bubble.until - a.t) / 6.5) }] : [])],
      killed(m) {
        if (m === foe) a.win();
      },
    };
    return play;
  },
};

// ---------------------------------------------------------------- Sylvara

const thirstyGarden: TrialDef = {
  layout: { w: 23, h: 17, floor: 'earth', wall: 'livingwood', light: 0.8 },
  play(a) {
    const BLOOM = 55;
    const spring = { x: 11.5, y: 8.5 };
    const plots = [{ x: 3.5, y: 3.5 }, { x: 11.5, y: 2.5 }, { x: 19.5, y: 3.5 }, { x: 3.5, y: 13.5 }, { x: 8, y: 14 }, { x: 19.5, y: 13.5 }].map((o, i) => ({ ...o, id: `p${i}`, water: rnd(0.45, 0.95), grow: 0, dead: false }));
    let cups = 0;
    const play: TrialPlay = {
      text: '',
      tick(dt) {
        for (const o of plots) {
          if (o.dead || o.grow >= 1) continue;
          o.water -= dt / 36;
          o.grow += dt / BLOOM;
          if (o.grow >= 1) a.fx('heal_area', o.x, o.y, { r: 1.2, skin: 'nature' });
          else if (o.water <= 0) {
            o.dead = true;
            a.say('🥀 Một luống cây đã héo', true);
          }
        }
        const dead = plots.filter((o) => o.dead).length;
        const done = plots.filter((o) => o.grow >= 1).length;
        play.text = `${cups ? `Còn ${cups} gáo nước` : 'Múc nước ở suối'} · nở hoa ${done}/6 (cần 5)`;
        play.left = Math.max(0, BLOOM - a.t);
        if (dead >= 2) a.lose('Vườn đã khô');
        else if (done + dead === 6) a.win();
      },
      marks: () => [
        { id: 'spring', ...spring, r: 1.1, icon: '⛲', look: 'cold', ...(cups < 2 ? { act: 'Múc nước' } : {}) },
        ...plots.map((o): TrialMark => ({
          id: o.id, x: o.x, y: o.y, r: 0.9, icon: o.dead ? '🥀' : o.grow >= 1 ? '🌸' : '🌱', look: o.dead ? 'off' : o.grow >= 1 ? 'good' : o.water < 0.3 ? 'bad' : 'idle',
          ...(o.dead || o.grow >= 1 ? {} : { bar: Math.max(0, o.water), ...(cups ? { act: 'Tưới cây' } : {}) }),
        })),
      ],
      act(id) {
        if (id === 'spring') cups = 2;
        const o = plots.find((q) => q.id === id);
        if (!o || !cups || o.dead || o.grow >= 1) return;
        cups--;
        o.water = Math.min(1, o.water + 0.65);
      },
    };
    return play;
  },
};

const herdDeer: TrialDef = {
  layout: { w: 28, h: 20, floor: 'livingwood', wall: 'livingwood', light: 0.85, start: { x: 24, y: 16 } },
  play(a) {
    const SEC = 140;
    const fold = { x: 5, y: 5, r: 3.6 };
    const deer = Array.from({ length: 5 }, () => {
      const o = a.spot([fold, a.p], 7);
      return { m: a.foe('deer', o.x, o.y, 50, 0, true), home: false, dir: rnd(0, TAU), turn: 0 };
    });
    let lost = 0;
    let touch = 0;
    const play: TrialPlay = {
      text: '',
      tick(dt) {
        for (const d of deer) {
          if (d.home) continue;
          const { m } = d;
          if (gap(m, fold) <= fold.r - 0.4) {
            d.home = true;
            a.fx('heal_area', m.x, m.y, { r: 1, skin: 'nature' });
            continue;
          }
          const far = a.dist(m);
          if (far < 1 && a.t > touch) {
            touch = a.t + 3;
            lost += 8;
            a.say('🦌 Bạn chạm vào nó: cả đàn hoảng sợ (−8 giây)', true);
          }
          if (far < 4) {
            // Runs straight away from the player; along the wall when it cannot.
            let best = -Infinity;
            let to = { x: m.x, y: m.y };
            for (let k = 0; k < 12; k++) {
              const dir = (k / 12) * TAU;
              const q = { x: m.x + Math.cos(dir) * 1.2, y: m.y + Math.sin(dir) * 1.2 };
              if (q.x < 1.6 || q.y < 1.6 || q.x > a.w - 1.6 || q.y > a.h - 1.6) continue;
              const score = Math.cos(dir - Math.atan2(m.y - a.p.y, m.x - a.p.x));
              if (score > best) (best = score), (to = q);
            }
            a.walk(m, to.x, to.y, 3.1, dt);
          } else {
            if (a.t > d.turn) (d.turn = a.t + rnd(1.5, 3)), (d.dir = rnd(0, TAU));
            a.walk(m, m.x + Math.cos(d.dir), m.y + Math.sin(d.dir), 0.5, dt);
          }
        }
        const n = deer.filter((d) => d.home).length;
        play.left = SEC - lost - a.t;
        play.text = `Đi vòng ra sau lưng để chúng chạy vào vòng rừng: ${n}/5`;
        if (n === 5) a.win();
        else if (play.left <= 0) a.lose('Đàn nai đã tản vào bóng tối');
      },
      marks: () => [{ id: 'fold', ...fold, icon: '🌳', look: 'good' }, { id: 'me', x: a.p.x, y: a.p.y, r: 4, look: 'off' }],
      hit: () => {
        if (a.t > touch) {
          touch = a.t + 3;
          lost += 15;
          a.say('🦌 Đừng đánh chúng! (−15 giây)', true);
        }
        return true;
      },
    };
    return play;
  },
};

const madBeasts: TrialDef = {
  layout: { w: 26, h: 19, floor: 'livingwood', wall: 'livingwood', light: 0.7 },
  play(a) {
    const NEED = 6;
    const flowers = [{ x: 5, y: 5 }, { x: 20.5, y: 5 }, { x: 13, y: 11 }].map((o) => ({ ...o, r: 1.9 }));
    const beasts = (['dire_wolf', 'boar', 'forest_wolf'] as const).map((k, i) => ({ m: a.foe(k, 6 + i * 6.5, 3, 30, 0.6, false), calm: 0 }));
    // Boars are peaceful by nature: this one is not.
    const play: TrialPlay = {
      text: '',
      tick(dt) {
        for (const b of beasts) {
          if (b.calm >= NEED) continue;
          b.m.provokeKey = a.p.key;
          b.m.provokeUntil = a.game.world.simTime + 5;
          if (flowers.some((f) => gap(f, b.m) <= f.r)) b.calm += dt;
          if (b.calm < NEED) continue;
          b.m.scripted = true;
          a.game.mobs.cancelWindup(b.m);
          a.fx('heal_area', b.m.x, b.m.y, { r: 1.4, skin: 'nature' });
        }
        const n = beasts.filter((b) => b.calm >= NEED).length;
        play.left = 100 - a.t;
        play.text = `Đứng sau vòng hoa để chúng đi xuyên qua nó: ${n}/3 đã nguôi`;
        if (n === 3) a.win();
        else if (a.t >= 100) a.lose('Cơn điên đã lấy mất chúng');
      },
      marks: () => [
        ...flowers.map((f, i): TrialMark => ({ id: `f${i}`, ...f, icon: '🌼', look: 'good' })),
        ...beasts.map((b, i): TrialMark => ({ id: `b${i}`, x: b.m.x, y: b.m.y, look: b.calm >= NEED ? 'good' : 'bad', bar: Math.min(1, b.calm / NEED) })),
      ],
      hit: () => true,
    };
    return play;
  },
};

// ---------------------------------------------------------------- Durgrim

const hammerBeat: TrialDef = {
  layout: { w: 15, h: 13, floor: 'carved', wall: 'carved', light: 0.5, props: [prop('furnace', 3, 2, 2, 2), prop('anvil', 9, 4), prop('anvil', 2, 8), prop('brazier', 12, 2)] },
  play(a) {
    const bellows = { x: 5.6, y: 4.6 };
    const anvil = { x: 9.5, y: 5.7 };
    let heat = 0.4;
    let good = 0;
    let bad = 0;
    let ready = 0;
    let band: [number, number] = [0.55, 0.75];
    const play: TrialPlay = {
      text: '', left: 80,
      tick(dt) {
        heat = Math.max(0, heat - dt * 0.055);
        play.left = 80 - a.t;
        play.bar = { v: heat, label: 'Độ nóng', band };
        play.text = `Nện khi thép nóng đúng khoảng: ${good}/12 · hỏng ${bad}/4`;
        if (a.t >= 80) a.lose('Thép đã nguội');
      },
      marks: () => [
        { id: 'bellows', ...bellows, r: 0.8, icon: '🔥', look: 'hot', act: 'Kéo bễ' },
        { id: 'anvil', ...anvil, r: 0.8, icon: '🔨', look: heat >= band[0] && heat <= band[1] ? 'good' : 'bad', act: 'Nện búa' },
      ],
      act(id) {
        if (id === 'bellows') {
          heat = Math.min(1, heat + 0.17);
          if (heat >= 1) a.hurt(0.06);
          return;
        }
        if (id !== 'anvil' || a.t < ready) return;
        ready = a.t + 0.6;
        if (heat >= band[0] && heat <= band[1]) {
          good++;
          a.fx('burst', anvil.x, anvil.y - 1, { r: 0.8, skin: 'fire' });
          if (good === 4) band = [0.3, 0.48];
          if (good === 8) band = [0.7, 0.86];
        } else {
          bad++;
          a.say(heat < band[0] ? '🔨 Thép còn nguội' : '🔨 Thép quá nóng, vỡ mẻ', true);
        }
        heat = Math.max(0, heat - 0.045);
        if (good >= 12) a.win();
        else if (bad >= 4) a.lose('Thanh thép đã hỏng');
      },
    };
    return play;
  },
};

const stoneEcho: TrialDef = {
  layout: { w: 28, h: 19, floor: 'carved', wall: 'carved', light: 0.35 },
  play(a) {
    const veins: (Pt & { found: boolean })[] = [];
    for (let i = 0; i < 3; i++) veins.push({ ...a.spot([a.p, ...veins], 7), found: false });
    let left = 12;
    let knocks: (Pt & { r: number })[] = [];
    const play: TrialPlay = {
      text: '',
      tick() {
        const n = veins.filter((v) => v.found).length;
        play.text = `Gõ để nghe: vòng tròn là khoảng cách tới mạch gần nhất. Tìm thấy ${n}/3, còn ${left} nhát`;
        play.left = 150 - a.t;
        if (n === 3) a.win();
        else if (left <= 0) a.lose('Hết nhát gõ, đá im lặng');
        else if (a.t >= 150) a.lose('Tiếng vọng đã tắt');
      },
      marks: () => [
        ...knocks.map((k, i): TrialMark => ({ id: `k${i}`, ...k, look: i === knocks.length - 1 ? 'hot' : 'off' })),
        ...veins.filter((v) => v.found).map((v, i): TrialMark => ({ id: `v${i}`, x: v.x, y: v.y, icon: '💎', r: 0.7, look: 'good' })),
        { id: 'knock', x: a.p.x, y: a.p.y, icon: '🔨', act: 'Gõ vào đá' },
      ],
      act(id) {
        if (id !== 'knock' || left <= 0) return;
        left--;
        const v = veins.filter((q) => !q.found).sort((p, q) => a.dist(p) - a.dist(q))[0];
        if (!v) return;
        const d = a.dist(v);
        if (d <= 1.4) {
          v.found = true;
          knocks = [];
          a.fx('burst', v.x, v.y, { r: 1.2, skin: 'earth' });
        } else knocks = [...knocks.slice(-3), { x: a.p.x, y: a.p.y, r: d }];
      },
    };
    return play;
  },
};

const holdSky: TrialDef = {
  layout: { w: 25, h: 19, floor: 'carved', wall: 'carved', light: 0.5, props: [prop('column', 6, 5), prop('column', 18, 5), prop('column', 6, 13), prop('column', 18, 13)] },
  play(a) {
    const SEC = 90;
    const cols = [{ x: 6.5, y: 5.5 }, { x: 18.5, y: 5.5 }, { x: 6.5, y: 13.5 }, { x: 18.5, y: 13.5 }].map((o, i) => ({ ...o, id: `c${i}`, hp: 1 }));
    const aim = new Map<string, { c: (typeof cols)[number]; hit: number }>();
    let next = 3;
    let prop1 = 0;
    const play: TrialPlay = {
      text: '', left: SEC,
      tick(dt) {
        play.left = SEC - a.t;
        const up = cols.filter((c) => c.hp > 0);
        if (a.t >= next && a.foes.size < 5) {
          next = a.t + Math.max(6, 10 - a.t / 22);
          const o = pick([{ x: 12.5, y: 2 }, { x: 2, y: 9.5 }, { x: 22.5, y: 9.5 }]);
          const m = a.foe('stone_sentinel', o.x, o.y, 0.9, 0, true);
          aim.set(m.id, { c: pick(up), hit: 0 });
        }
        for (const m of a.foes.values()) {
          const t = aim.get(m.id);
          if (!t) continue;
          if (t.c.hp <= 0) t.c = pick(up);
          if (gap(m, t.c) > 1.25) {
            a.walk(m, t.c.x, t.c.y, 1.5, dt);
            t.hit = a.t + 1;
          } else if (a.t >= t.hit) {
            t.hit = a.t + 1.8;
            t.c.hp = Math.max(0, t.c.hp - 0.13);
            a.fx('burst', t.c.x, t.c.y, { r: 1, skin: 'earth' });
            if (t.c.hp <= 0) a.say('🏛️ Một cây cột đã sập', true);
          }
        }
        const down = cols.filter((c) => c.hp <= 0).length;
        play.text = `Đập người đá, chống lại cột nứt${down ? `. ${down} cột đã sập, sập nữa là hết` : ''}`;
        if (down >= 2) a.lose('Mái vòm đã sập');
        else if (a.t >= SEC) a.win();
      },
      marks: () => cols.map((c) => ({ id: c.id, x: c.x, y: c.y, r: 1.2, icon: '🏛️', look: c.hp <= 0 ? 'off' : c.hp < 0.4 ? 'bad' : 'idle', bar: c.hp, ...(c.hp > 0 && c.hp < 1 ? { act: 'Chống cột' } : {}) })),
      act(id) {
        const c = cols.find((q) => q.id === id);
        if (!c || c.hp <= 0 || a.t < prop1) return;
        prop1 = a.t + 1;
        c.hp = Math.min(1, c.hp + 0.12);
      },
    };
    return play;
  },
};

// ---------------------------------------------------------------- Nyxara

const PILLARS = [[6, 11], [10, 11], [17, 11], [21, 11], [8, 7], [13, 7], [14, 7], [19, 7], [5, 4], [11, 4], [16, 4], [22, 4]] as const;
const silentWalk: TrialDef = {
  layout: { w: 28, h: 17, floor: 'dirt', wall: 'gothic', light: 0.3, props: PILLARS.map(([x, y]) => prop('column', x, y, 1, 1)) },
  play(a) {
    const HALF = 0.45;
    const LEN = 5;
    const start = { x: a.p.x, y: a.p.y };
    const candle = { x: 14, y: 2 };
    const guards = ([[3.5, 9.5, 12, 9.5], [24, 9.5, 15.5, 9.5], [4, 5.9, 23.5, 5.9], [20, 2.6, 7.5, 2.6]] as const).map(([x, y, x2, y2]) => {
      const m = a.foe('grave_hound', x, y, 60, 0, true);
      return { m, a: { x, y }, b: { x: x2, y: y2 }, to: 1, wait: 0, look: 0 };
    });
    let has = false;
    let seen = 0;
    let caught = 0;
    const play: TrialPlay = {
      text: '',
      tick(dt) {
        let inSight = false;
        for (const g of guards) {
          const to = g.to ? g.b : g.a;
          if (a.t < g.wait) g.m.a += dt * 1.6 * g.look;
          else if (gap(g.m, to) < 0.15) {
            g.to = 1 - g.to;
            g.wait = a.t + 1.8;
            g.look = Math.random() < 0.5 ? 1 : -1;
          } else a.walk(g.m, to.x, to.y, 1.7, dt);
          const d = a.dist(g.m);
          const off = Math.atan2(a.p.y - g.m.y, a.p.x - g.m.x) - g.m.a;
          if ((d <= LEN && Math.cos(off) >= Math.cos(HALF) && sightClear(a.room.map, g.m.x, g.m.y, a.p.x, a.p.y)) || d < 0.9) inSight = true;
        }
        seen = Math.max(0, seen + (inSight ? dt : -dt * 0.7));
        if (seen >= 0.8) {
          seen = 0;
          caught++;
          has = false;
          a.fx('burst', a.p.x, a.p.y, { r: 1.2, skin: 'shadow' });
          a.put(start.x, start.y);
          a.say(`👁️ Bị bắt gặp (${caught}/3)`, true);
        }
        play.left = 180 - a.t;
        play.bar = { v: Math.min(1, seen / 0.8), label: 'Bị nhìn thấy' };
        play.text = has ? 'Đã có nến: quay về chỗ bắt đầu' : 'Lấy ngọn nến ở cuối sảnh, nấp sau cột';
        if (has && a.dist(start) <= 1.2) a.win();
        else if (caught >= 3) a.lose('Lính canh đã thuộc mặt bạn');
        else if (a.t >= 180) a.lose('Trời đã sáng');
      },
      marks: () => [
        ...guards.map((g, i): TrialMark => ({ id: `g${i}`, x: g.m.x, y: g.m.y, look: 'bad', cone: { a: g.m.a, half: HALF, len: LEN } })),
        ...(has ? [{ id: 'home', ...start, r: 1.2, icon: '🚪', look: 'good' as const }] : [{ id: 'candle', ...candle, r: 0.8, icon: '🕯️', act: 'Lấy nến' }]),
      ],
      act(id) {
        if (id === 'candle' && !has) has = true;
      },
      hit: () => true,
    };
    return play;
  },
};

const candleMemory: TrialDef = {
  layout: { w: 17, h: 15, floor: 'stone', wall: 'gothic', light: 0.25, start: { x: 8.5, y: 8 } },
  play(a) {
    const at = Array.from({ length: 7 }, (_, i) => ({ x: 8.5 + Math.cos((i / 7) * TAU - Math.PI / 2) * 5, y: 7 + Math.sin((i / 7) * TAU - Math.PI / 2) * 4.6 }));
    let len = 3;
    let seq: number[] = [];
    let from = 0;
    let done = 0;
    let errors = 0;
    let glow: { i: number; until: number; ok: boolean } | null = null;
    const deal = () => {
      seq = [];
      while (seq.length < len) {
        const k = int(7);
        if (k !== seq[seq.length - 1]) seq.push(k);
      }
      from = a.t + 1.2;
      done = 0;
    };
    deal();
    const STEP = 0.85;
    const showing = () => a.t < from + seq.length * STEP;
    const play: TrialPlay = {
      text: '',
      tick() {
        play.text = showing() ? `Nhìn thứ tự: ${seq.length} ngọn nến` : `Thắp lại đúng thứ tự: ${done}/${seq.length} · sai ${errors}/3`;
        play.left = 150 - a.t;
        if (a.t >= 150) a.lose('Những ngọn nến đã cháy hết');
      },
      marks: () => {
        const k = Math.floor((a.t - from) / STEP);
        const lit = a.t >= from && showing() && (a.t - from) % STEP < STEP * 0.75 ? seq[k] : undefined;
        return at.map((o, i): TrialMark => {
          const g = glow && glow.i === i && glow.until > a.t ? glow : null;
          return { id: `n${i}`, ...o, r: lit === i || g ? 1 : 0.6, icon: lit === i || g ? '🔥' : '🕯️', look: g ? (g.ok ? 'good' : 'bad') : lit === i ? 'hot' : 'off', ...(showing() ? {} : { act: 'Thắp nến' }) };
        });
      },
      act(id) {
        if (showing()) return;
        const i = Number(id.slice(1));
        const ok = seq[done] === i;
        glow = { i, until: a.t + 0.6, ok };
        if (!ok) {
          errors++;
          if (errors >= 3) return a.lose('Những ngọn nến đã quên bạn');
          a.say('🕯️ Sai rồi, xem lại một thứ tự khác', true);
          return deal();
        }
        done++;
        if (done < seq.length) return;
        if (len >= 6) return a.win();
        len++;
        deal();
      },
    };
    return play;
  },
};

const DOORS = ['đỏ', 'xanh', 'vàng'] as const;
const threeStatues: TrialDef = {
  layout: { w: 21, h: 14, floor: 'marble', wall: 'gothic', light: 0.4, props: [prop('statue', 4, 5), prop('statue', 10, 5), prop('statue', 16, 5)] },
  play(a) {
    interface Say { text: string; ok: (d: number) => boolean }
    const all: Say[] = DOORS.flatMap((c, i): Say[] => [
      { text: `Cửa ${c} là lối ra`, ok: (d) => d === i },
      { text: `Cửa ${c} không phải lối ra`, ok: (d) => d !== i },
    ]);
    let says: Say[] = [];
    let door = 0;
    let streak = 0;
    let errors = 0;
    const deal = () => {
      for (;;) {
        says = shuffled(all).slice(0, 3);
        const fit = [0, 1, 2].filter((d) => says.filter((q) => q.ok(d)).length === 1);
        if (fit.length !== 1) continue;
        door = fit[0]!;
        return;
      }
    };
    deal();
    const doors = [{ x: 4.5, y: 2 }, { x: 10.5, y: 2 }, { x: 16.5, y: 2 }];
    const play: TrialPlay = {
      text: '',
      tick() {
        play.text = `Chỉ một pho tượng nói thật. Đúng ${streak}/3 · sai ${errors}/2`;
        play.left = 150 - a.t;
        if (a.t >= 150) a.lose('Các pho tượng đã im tiếng');
      },
      marks: () => [
        ...says.map((q, i): TrialMark => ({ id: `s${i}`, x: 4.5 + i * 6, y: 6.6, icon: '🗿', label: `"${q.text}"` })),
        ...doors.map((o, i): TrialMark => ({ id: `d${i}`, ...o, r: 1, icon: ['🟥', '🟦', '🟨'][i]!, label: `Cửa ${DOORS[i]}`, act: `Mở cửa ${DOORS[i]}` })),
      ],
      act(id) {
        if (!id.startsWith('d')) return;
        const ok = Number(id.slice(1)) === door;
        const o = doors[Number(id.slice(1))]!;
        a.fx('burst', o.x, o.y, { r: 1.4, skin: ok ? 'holy' : 'shadow' });
        if (ok) {
          if (++streak >= 3) return a.win();
        } else {
          streak = 0;
          errors++;
          a.hurt(0.25);
          if (errors >= 2) return a.lose('Hai lần tin nhầm lời');
          a.say('🗿 Pho tượng đã nói dối, và bạn đã tin', true);
        }
        a.put(10.5, 11);
        deal();
      },
    };
    return play;
  },
};

// ---------------------------------------------------------------- Vaelor

const stormDuel: TrialDef = {
  layout: { w: 23, h: 17, floor: 'stone', wall: 'crystal', light: 0.7 },
  play(a) {
    const foe = a.foe('drake_rider', 11.5, 4, 4.5, 0.5, false);
    const bolts = new Strikes(a, 2.4, 1.1, 1.5, 0.16);
    return {
      text: 'Hạ chiến binh bão. Vòng đỏ dưới chân là sét: đừng đứng yên',
      tick: () => bolts.tick(),
      marks: () => [],
      killed(m) {
        if (m === foe) a.win();
      },
    };
  },
};

const stormEye: TrialDef = {
  layout: { w: 27, h: 20, floor: 'stone', wall: 'crystal', light: 0.6, start: { x: 13.5, y: 11 } },
  play(a) {
    const SEC = 70;
    const eye = { x: 13.5, y: 10, r: 4.2 };
    let to = a.spot([eye], 5);
    let next = 7;
    const play: TrialPlay = {
      text: 'Ở trong mắt bão. Nó trôi và hẹp dần', left: SEC,
      tick(dt) {
        play.left = SEC - a.t;
        eye.r = 4.2 - 2 * Math.min(1, a.t / SEC);
        const d = gap(eye, to);
        if (d < 0.3) to = a.spot([eye], 6, { x0: 4, y0: 4, x1: 22, y1: 15 });
        else {
          eye.x += ((to.x - eye.x) / d) * 0.95 * dt;
          eye.y += ((to.y - eye.y) / d) * 0.95 * dt;
        }
        if (a.dist(eye) > eye.r) a.hurt(0.075 * dt);
        if (a.t >= next && a.foes.size < 3) {
          next = a.t + 11;
          const o = a.spot([a.p], 7);
          a.foe('storm_harpy', o.x, o.y, 0.6, 0.5, false);
        }
        if (a.t >= SEC) a.win();
      },
      marks: () => [{ id: 'eye', x: eye.x, y: eye.y, r: eye.r, look: a.dist(eye) <= eye.r ? 'good' : 'bad' }],
    };
    return play;
  },
};

const leadBolt: TrialDef = {
  layout: { w: 23, h: 17, floor: 'stone', wall: 'crystal', light: 0.6 },
  play(a) {
    const foe = a.foe('trident_automaton', 11.5, 4, 4, 0.7, false);
    let broken = 0;
    const bolts = new Strikes(a, 3, 1.3, 1.8, 0.18, (o) => {
      if (gap(o, foe) > 2.2) return;
      broken = a.t + 7;
      a.say('⚡ Khiên của hắn đã vỡ: đánh ngay!');
    });
    const play: TrialPlay = {
      text: '',
      tick() {
        bolts.tick();
        play.text = broken > a.t ? 'Khiên đã vỡ: đánh!' : 'Dụ sét đánh trúng kẻ mang khiên, rồi lăn ra khỏi vòng đỏ';
        play.bar = broken > a.t ? { v: (broken - a.t) / 7, label: 'Khiên vỡ' } : undefined;
      },
      marks: () => (broken > a.t ? [] : [{ id: 'shield', x: foe.x, y: foe.y, r: 1, icon: '🛡️', look: 'cold' }]),
      hit: () => broken <= a.t,
      killed(m) {
        if (m === foe) a.win();
      },
    };
    return play;
  },
};

// ---------------------------------------------------------------- Morrigan

const soulBehind: TrialDef = {
  layout: { w: 38, h: 9, floor: 'bone', wall: 'bone', light: 0.35, start: { x: 3, y: 4.5 } },
  play(a) {
    const LAG = 3;
    const ON = 1.4;
    const CYCLE = 3.6;
    const blades = [8, 13, 18, 23, 28, 32].map((x) => ({ x: x + 0.5, ph: rnd(0, CYCLE), up: false }));
    const path: { t: number; x: number; y: number }[] = [];
    let soul = { x: a.p.x, y: a.p.y };
    let life = 3;
    let mine = 0;
    let its = 0;
    const play: TrialPlay = {
      text: '',
      tick() {
        path.push({ t: a.t, x: a.p.x, y: a.p.y });
        while (path.length > 1 && path[1]!.t <= a.t - LAG) path.shift();
        soul = { x: path[0]!.x, y: path[0]!.y };
        for (const b of blades) {
          b.up = (a.t + b.ph) % CYCLE < ON;
          if (!b.up) continue;
          if (Math.abs(a.p.x - b.x) < 0.45 && a.t > mine) {
            mine = a.t + 1.2;
            a.hurt(0.2, true);
          }
          if (a.t > LAG && Math.abs(soul.x - b.x) < 0.4 && a.t > its) {
            its = a.t + 1.2;
            life--;
            a.fx('burst', soul.x, soul.y, { r: 1, skin: 'spirit' });
            a.say(`👻 Linh hồn trúng lưỡi hái (còn ${life})`, true);
          }
        }
        play.text = `Linh hồn bước đúng chỗ bạn đứng 3 giây trước. Còn ${life} mạng`;
        play.left = 120 - a.t;
        if (life <= 0) a.lose('Linh hồn đã tan');
        else if (soul.x > 34.5) a.win();
        else if (a.t >= 120) a.lose('Cầu tro đã sập');
      },
      marks: () => [
        ...blades.map((b, i): TrialMark => {
          const left = (a.t + b.ph) % CYCLE;
          return { id: `b${i}`, x: b.x, y: 1.2, to: { x: b.x, y: 7.8 }, look: b.up ? 'bad' : left > CYCLE - 0.6 ? 'hot' : 'off' };
        }),
        { id: 'soul', ...soul, icon: '👻', look: 'cold', r: 0.5, bar: life / 3 },
        { id: 'goal', x: 35.5, y: 4.5, r: 1.2, icon: '⚰️', look: 'good' },
      ],
    };
    return play;
  },
};

const GATES = ['rest', 'atone', 'forget'] as const;
type Gate = (typeof GATES)[number];
const GATE_NAME: Record<Gate, string> = { rest: 'Yên Nghỉ', atone: 'Chuộc Lỗi', forget: 'Lãng Quên' };
/** `sign` on the soul outranks what it says. */
const SOULS: { gate: Gate; text: string; sign?: 'flower' | 'chain' | 'hollow' }[] = [
  { gate: 'rest', text: 'Tôi trồng lúa bốn mươi năm. Con tôi đã lo xong đám tang.' },
  { gate: 'rest', text: 'Tôi canh ngọn hải đăng. Đêm cuối, không con thuyền nào bị lạc.' },
  { gate: 'rest', text: 'Tôi mệt rồi. Mọi người ở nhà đều khỏe cả.' },
  { gate: 'rest', text: 'Tôi là kẻ tệ nhất làng! Ai cũng nói thế mà cười.', sign: 'flower' },
  { gate: 'rest', text: 'Đừng cho tôi qua. Tôi không xứng đáng.', sign: 'flower' },
  { gate: 'atone', text: 'Tôi mở cổng cho kẻ cướp để cứu mình. Giờ tôi muốn sửa.' },
  { gate: 'atone', text: 'Tôi lấy túi thuốc của người ốm. Bà ấy không qua khỏi.' },
  { gate: 'atone', text: 'Tôi đã hứa quay lại đón họ. Tôi không quay lại.' },
  { gate: 'atone', text: 'Tôi chưa từng làm hại ai, thật đấy.', sign: 'chain' },
  { gate: 'atone', text: 'Tôi sống tử tế, hãy cho tôi nghỉ ngơi.', sign: 'chain' },
  { gate: 'forget', text: 'Tên tôi là... tôi vừa mới nhớ xong mà.' },
  { gate: 'forget', text: 'Có tiếng ai hát. Tôi không biết đó là ai, nhưng tôi khóc.' },
  { gate: 'forget', text: 'Xin lấy hết đi. Nhớ thêm một đêm nữa là tôi vỡ mất.' },
  { gate: 'forget', text: 'Tôi nhớ rõ từng người tôi đã phản bội.', sign: 'hollow' },
  { gate: 'forget', text: 'Đời tôi đẹp lắm, tôi kể cho mà nghe.', sign: 'hollow' },
];
const SIGN = { flower: '🌼 đeo vòng hoa', chain: '🔗 kéo theo xiềng', hollow: '👁️ mắt trống rỗng' } as const;
const threeGates: TrialDef = {
  layout: { w: 23, h: 14, floor: 'bone', wall: 'gothic', light: 0.35, start: { x: 11.5, y: 9.5 } },
  play(a) {
    // Three of each, at least one of them signed, so nobody can count on the words alone.
    const line = shuffled(GATES.flatMap((g) => {
      const mine = SOULS.filter((s) => s.gate === g);
      return [...shuffled(mine.filter((s) => s.sign)).slice(0, 1), ...shuffled(mine.filter((s) => !s.sign)).slice(0, 2)];
    }));
    let i = 0;
    let errors = 0;
    let begun = 0;
    const at: Record<Gate, Pt> = { rest: { x: 4.5, y: 3 }, atone: { x: 11.5, y: 2.5 }, forget: { x: 18.5, y: 3 } };
    const icon: Record<Gate, string> = { rest: '🌼', atone: '🔗', forget: '👁️' };
    const play: TrialPlay = {
      text: '',
      tick() {
        const s = line[i]!;
        play.text = `Hồn ${i + 1}/9: "${s.text}"${s.sign ? ` (${SIGN[s.sign]})` : ''} · sai ${errors}/2`;
        play.left = 22 - (a.t - begun);
        if (play.left <= 0) {
          begun = a.t;
          if (++errors >= 2) return a.lose('Hai linh hồn đã lạc lối');
          a.say('👻 Linh hồn không đợi thêm được nữa', true);
          next();
        }
      },
      marks: () => [
        ...GATES.map((g): TrialMark => ({ id: g, ...at[g], r: 1.2, icon: icon[g], label: `Cổng ${GATE_NAME[g]}`, act: `Đưa qua cổng ${GATE_NAME[g]}` })),
        { id: 'soul', x: 11.5, y: 7, icon: '👻', look: 'cold', r: 0.6, ...(line[i]?.sign ? { label: SIGN[line[i]!.sign!] } : {}) },
      ],
      act(id) {
        const s = line[i]!;
        const ok = id === s.gate;
        a.fx('burst', at[id as Gate].x, at[id as Gate].y, { r: 1.2, skin: ok ? 'spirit' : 'shadow' });
        if (!ok) {
          errors++;
          a.say(`Linh hồn ấy thuộc về cổng ${GATE_NAME[s.gate]}`, true);
          if (errors >= 2) return a.lose('Hai linh hồn đã lạc lối');
        }
        a.put(11.5, 9.5);
        next();
      },
    };
    const next = () => {
      begun = a.t;
      if (++i >= line.length) {
        i = line.length - 1;
        a.win();
      }
    };
    return play;
  },
};

const ownCandle: TrialDef = {
  layout: { w: 27, h: 19, floor: 'bone', wall: 'gothic', light: 0.3 },
  play(a) {
    const souls: (Pt & { id: string; free: boolean })[] = [];
    for (let i = 0; i < 7; i++) souls.push({ ...a.spot([a.p, ...souls], 5.5), id: `s${i}`, free: false });
    const shades = [0, 1, 2].map(() => {
      const o = a.spot([a.p], 8);
      return { m: a.foe('wailing_shade', o.x, o.y, 60, 0, true), to: a.spot(), bite: 0 };
    });
    let wax = 1;
    let work: { id: string; until: number } | null = null;
    const play: TrialPlay = {
      text: '',
      tick(dt) {
        wax -= dt / 38;
        for (const s of shades) {
          if (gap(s.m, s.to) < 0.5 || !a.walk(s.m, s.to.x, s.to.y, 1.9, dt)) s.to = Math.random() < 0.45 ? { x: a.p.x, y: a.p.y } : a.spot();
          if (a.dist(s.m) > 1 || a.t < s.bite) continue;
          s.bite = a.t + 2.5;
          wax -= 0.12;
          work = null;
          a.fx('burst', a.p.x, a.p.y, { r: 1, skin: 'shadow' });
          a.say('🕯️ Oan hồn thổi vào ngọn nến', true);
        }
        if (work) {
          const s = souls.find((q) => q.id === work!.id)!;
          if (a.dist(s) > 2) work = null;
          else if (a.t >= work.until) {
            s.free = true;
            work = null;
            wax = Math.min(1, wax + 0.15);
            a.fx('heal_area', s.x, s.y, { r: 1.2, skin: 'spirit' });
          }
        }
        const n = souls.filter((s) => s.free).length;
        play.text = `Gỡ xích cho các linh hồn: ${n}/7. Mỗi hồn được thả cho lại chút sáp`;
        play.bar = { v: Math.max(0, wax), label: 'Nến', band: [0.25, 1] };
        a.p.hp = Math.max(1, wax * a.p.eff.maxHp);
        if (n === 7) a.win();
        else if (wax <= 0) a.lose('Ngọn nến đã tàn');
      },
      marks: () => souls.map((s): TrialMark => ({
        id: s.id, x: s.x, y: s.y, r: 0.8, icon: s.free ? '🕊️' : '🔗', look: s.free ? 'good' : 'idle',
        ...(s.free ? {} : work?.id === s.id ? { bar: 1 - (work.until - a.t) / 1.3 } : { act: 'Gỡ xích' }),
      })),
      act(id) {
        const s = souls.find((q) => q.id === id);
        if (s && !s.free) work = { id, until: a.t + 1.3 };
      },
      hit: () => true,
    };
    return play;
  },
};

// ---------------------------------------------------------------- Ssethis

const rightDose: TrialDef = {
  layout: { w: 17, h: 13, floor: 'carved', wall: 'carved', light: 0.55, props: [prop('cauldron', 8, 4)] },
  play(a) {
    const JARS = [{ id: 'j0', x: 4, y: 6.5, icon: '🔴', v: 3, s: 1 }, { id: 'j1', x: 8.5, y: 8.5, icon: '🟢', v: 1, s: 2 }, { id: 'j2', x: 13, y: 6.5, icon: '🔵', v: 2, s: 0 }] as const;
    let want = { v: 0, s: 0 };
    let have = { v: 0, s: 0 };
    let round = 0;
    let errors = 0;
    const deal = () => {
      want = { v: 0, s: 0 };
      have = { v: 0, s: 0 };
      for (const [k, j] of [...JARS, pick(JARS), ...Array.from({ length: round + 1 }, () => pick(JARS))].entries()) {
        if (k === 0 && round === 0) continue;
        want.v += j.v;
        want.s += j.s;
      }
    };
    deal();
    const play: TrialPlay = {
      text: '', left: 120,
      tick() {
        play.left = 120 - a.t;
        play.text = `Liều ${round + 1}/3: Nọc ${have.v}/${want.v} · Tê ${have.s}/${want.s} (đỏ 3+1, xanh lá 1+2, xanh dương 2+0) · sai ${errors}/2`;
        play.bar = { v: Math.min(1, (have.v + have.s) / (want.v + want.s)), label: 'Vạc', band: [0.98, 1] };
        if (a.t >= 120) a.lose('Thuốc đã nguội');
      },
      marks: () => [
        ...JARS.map((j): TrialMark => ({ id: j.id, x: j.x, y: j.y, r: 0.8, icon: j.icon, label: `Nọc ${j.v}, Tê ${j.s}`, act: 'Rót một giọt' })),
        { id: 'pot', x: 8.5, y: 4.5, r: 1.1, icon: '⚗️', look: have.v === want.v && have.s === want.s ? 'good' : 'idle', label: `${have.v}/${want.v} · ${have.s}/${want.s}` },
      ],
      act(id) {
        const j = JARS.find((q) => q.id === id);
        if (!j) return;
        have.v += j.v;
        have.s += j.s;
        if (have.v === want.v && have.s === want.s) {
          a.fx('burst', 8.5, 5.5, { r: 1.4, skin: 'poison' });
          if (++round >= 3) return a.win();
          return deal();
        }
        if (have.v > want.v || have.s > want.s) {
          errors++;
          a.hurt(0.35);
          if (errors >= 2) return a.lose('Quá liều');
          a.say('⚗️ Quá liều! Đổ đi làm lại', true);
          deal();
        }
      },
    };
    return play;
  },
};

const serpentGaze: TrialDef = {
  layout: { w: 46, h: 9, floor: 'carved', wall: 'carved', light: 0.5, start: { x: 4, y: 4.5 } },
  play(a) {
    let open = false;
    let until = 3;
    let since = 0;
    let fog = -3;
    let last = { x: a.p.x, y: a.p.y };
    let next = 0;
    const WARN = 0.6;
    const play: TrialPlay = {
      text: '',
      tick(dt) {
        if (a.t >= until) {
          open = !open;
          since = a.t;
          until = a.t + (open ? rnd(1.3, 2.3) : rnd(1.6, 3.2));
        }
        const v = Math.hypot(a.p.x - last.x, a.p.y - last.y) / Math.max(dt, 0.001);
        last = { x: a.p.x, y: a.p.y };
        if (open && a.t - since > 0.35 && v > 0.6 && a.t > next) {
          next = a.t + 1;
          a.hurt(0.3);
          a.fx('burst', a.p.x, a.p.y, { r: 1, skin: 'poison' });
          a.say('👁️ Mẹ Rắn thấy bạn', true);
        }
        fog += 0.8 * dt;
        if (a.p.x < fog) a.hurt(0.15 * dt);
        const soon = !open && until - a.t < WARN;
        play.text = open ? 'Mắt mở: ĐỨNG IM' : soon ? 'Mắt sắp mở...' : 'Mắt nhắm: đi mau, sương độc đang theo sau';
        play.bar = { v: Math.min(1, Math.max(0, a.p.x / 43)), label: 'Đường đi' };
        if (a.p.x >= 43) a.win();
      },
      marks: () => [
        { id: 'eye', x: Math.min(44, a.p.x + 3), y: 1.4, icon: open ? '👁️' : '➖', look: open ? 'bad' : until - a.t < WARN ? 'hot' : 'good', r: 0.8 },
        { id: 'fog', x: Math.max(1, fog), y: 1.1, to: { x: Math.max(1, fog), y: 7.9 }, look: 'bad' },
        { id: 'goal', x: 44, y: 4.5, r: 1.2, icon: '🐍', look: 'good' },
      ],
    };
    return play;
  },
};

const venomCure: TrialDef = {
  layout: { w: 23, h: 17, floor: 'carved', wall: 'carved', light: 0.5, start: { x: 11.5, y: 9 } },
  play(a) {
    const KIND = [{ icon: '🔴', name: 'đỏ' }, { icon: '🟢', name: 'xanh lá' }, { icon: '🔵', name: 'xanh dương' }] as const;
    let at = [{ x: 4.5, y: 4 }, { x: 18.5, y: 4 }, { x: 11.5, y: 13.5 }];
    let n = 0;
    let bite: { k: number; from: number; sec: number } | null = null;
    let next = 2.5;
    const end = (ok: boolean) => {
      bite = null;
      n++;
      next = a.t + 1.4;
      if (!ok) a.hurt(0.34);
      else a.fx('heal_area', a.p.x, a.p.y, { r: 1.2, skin: 'nature' });
      if (n % 3 === 0) at = [at[1]!, at[2]!, at[0]!];
      if (!a.end && n >= 9 && a.p.hp > 1) a.win();
    };
    const play: TrialPlay = {
      text: '',
      tick() {
        if (!bite && a.t >= next) {
          bite = { k: int(3), from: a.t, sec: Math.max(4.2, 6.6 - n * 0.27) };
          a.fx('burst', a.p.x, a.p.y, { r: 0.9, skin: 'poison' });
        }
        play.text = bite ? `Nọc ${KIND[bite.k]!.name} ${KIND[bite.k]!.icon}: chạy tới vạc cùng màu!` : `Vết cắn ${n}/9. Cứ ba vết, các vạc đổi chỗ`;
        play.left = bite ? bite.sec - (a.t - bite.from) : undefined;
        play.bar = bite ? { v: 1 - (a.t - bite.from) / bite.sec, label: `Nọc ${KIND[bite.k]!.name}` } : undefined;
        if (bite && a.t - bite.from >= bite.sec) {
          a.say('🐍 Nọc đã ngấm', true);
          end(false);
        }
      },
      marks: () => [
        ...at.map((o, i): TrialMark => ({ id: `v${i}`, ...o, r: 1.2, icon: KIND[i]!.icon, label: `Vạc ${KIND[i]!.name}`, look: bite?.k === i ? 'good' : 'idle', ...(bite ? { act: 'Uống' } : {}) })),
        ...(bite ? [{ id: 'me', x: a.p.x, y: a.p.y, r: 0.6, icon: KIND[bite.k]!.icon, look: 'bad' as const }] : []),
      ],
      act(id) {
        if (!bite || !id.startsWith('v')) return;
        const ok = Number(id.slice(1)) === bite.k;
        if (!ok) a.say('🐍 Nhầm vạc', true);
        end(ok);
      },
    };
    return play;
  },
};

export const TRIAL_LIST: Record<GodId, [TrialDef, TrialDef, TrialDef]> = {
  solara: [keepFire, pilgrims, firstRay],
  thalor: [currentRace, tideRhythm, abyssHeart],
  sylvara: [thirstyGarden, herdDeer, madBeasts],
  durgrim: [hammerBeat, stoneEcho, holdSky],
  nyxara: [silentWalk, candleMemory, threeStatues],
  vaelor: [stormDuel, stormEye, leadBolt],
  morrigan: [soulBehind, threeGates, ownCandle],
  ssethis: [rightDose, serpentGaze, venomCure],
};

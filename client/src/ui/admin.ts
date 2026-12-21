/** In-game admin panel. */
import { EQ_FAMILIES, EQ_TIERS, PLAN_FAMILIES, PLAN_TIERS, SMITH_MAX, planId, CLASSES, CLASS_IDS, ITEMS, SKILLS, SKILL_IDS, SKILL_MAX_LEVEL, STACK_MAX, STAGE_NAMES, ASCENSIONS, BASIC_CLASSES, TALENTS, TALENT_ORDER, TIERS, TIER_IDS } from '../../../shared/index';
import type { PlanId, AdminCommand, ClassId, ItemId, LairState, S2C, SkillId, TalentId, Tier } from '../../../shared/index';
import { el } from '../util/dom';
import { accountTools } from './accounts';
import { RegistrationTools } from './registration';
import { resetWorldTools, type ResetWorldTools } from './resetWorld';
import { Panel } from './panel';
import { toast } from './toast';

type Status = Extract<S2C, { t: 'status' }>;

export class AdminPanel extends Panel {
  private readonly online = el('span');
  private readonly autoClose: HTMLInputElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly kickName: HTMLInputElement;
  private readonly giveName: HTMLInputElement;
  private readonly giveItem: HTMLSelectElement;
  private readonly giveQty: HTMLInputElement;
  private readonly dayInput: HTMLInputElement;
  private confirmTimer = 0;
  private readonly resetTools: ResetWorldTools;
  private readonly inspectOut = el('div', { class: 'admin-inspect' });
  /** Registration mode, invite codes, approvals (agent T, registration.ts). */
  private readonly regTools = new RegistrationTools((cmd) => this.send(cmd));

  constructor(
    private readonly send: (cmd: AdminCommand) => void,
    onClose: () => void,
    /** Lairs the client knows (game.atlas.lairs); the admin can revealMap first to know them all. */
    private readonly getLairs: () => Iterable<LairState> = () => [],
  ) {
    super('⚙ Quản trị', 'panel-admin', onClose);

    this.autoClose = el('input', { type: 'checkbox' });
    this.autoClose.addEventListener('change', () => {
      this.send({ cmd: 'autoClose', value: this.autoClose.checked });
      this.autoClose.blur();
    });

    this.closeBtn = el('button', { class: 'btn btn-danger', text: '🔒 Đóng thế giới', onclick: () => this.onCloseWorld() });

    this.kickName = el('input', { type: 'text', placeholder: 'Tên người chơi', maxLength: 32, autocomplete: 'off' });
    const kick = () => {
      const name = this.kickName.value.trim();
      if (!name) return;
      this.send({ cmd: 'kick', name });
      this.kickName.value = '';
    };
    this.kickName.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        kick();
      } else if (e.key === 'Escape') {
        this.kickName.blur();
      }
    });

    this.giveName = el('input', { type: 'text', placeholder: 'Tên người chơi', maxLength: 32, autocomplete: 'off' });
    this.giveItem = el(
      'select',
      {},
      (Object.keys(ITEMS) as ItemId[]).map((id) => el('option', { value: id, text: `${ITEMS[id].icon} ${ITEMS[id].name}` })),
    );
    this.giveQty = el('input', { type: 'number', min: 1, max: STACK_MAX, value: 10, class: 'qty-input' });
    const give = () => {
      const name = this.giveName.value.trim();
      const qty = Math.floor(Number(this.giveQty.value));
      if (!name) {
        toast('Nhập tên người chơi', 'error');
        return;
      }
      if (!(qty >= 1 && qty <= STACK_MAX)) {
        toast(`Số lượng phải từ 1 đến ${STACK_MAX}`, 'error');
        return;
      }
      this.send({ cmd: 'give', name, item: this.giveItem.value as ItemId, qty });
    };
    for (const input of [this.giveName, this.giveQty, this.giveItem] as HTMLElement[]) {
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          give();
        } else if (e.key === 'Escape') input.blur();
      });
    }
    this.giveItem.addEventListener('change', () => this.giveItem.blur());

    this.dayInput = el('input', { type: 'number', min: 1, max: 999, value: 1, class: 'qty-input' });
    const setDay = () => {
      const day = Math.floor(Number(this.dayInput.value));
      if (!(day >= 1 && day <= 999)) {
        toast('Ngày phải từ 1 đến 999', 'error');
        return;
      }
      this.send({ cmd: 'setDay', day });
    };
    this.dayInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        setDay();
      } else if (e.key === 'Escape') this.dayInput.blur();
    });

    // Reset the world (danger zone): the button only works after typing RESET.
    this.resetTools = resetWorldTools((cmd) => this.send(cmd));

    this.body.append(
      el('div', { class: 'admin-grid' }, [
        el('span', { class: 'muted', text: 'Đang online' }),
        this.online,
      ]),
      // world is always on (2026-12-18): no auto-close option
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'btn', text: '💾 Lưu ngay', onclick: () => this.send({ cmd: 'save' }) }),
        el('button', { class: 'btn', text: '☀️ Chuyển sang ngày', onclick: () => this.send({ cmd: 'setTime', value: 'day' }) }),
        el('button', { class: 'btn', text: '🌙 Chuyển sang đêm', onclick: () => this.send({ cmd: 'setTime', value: 'night' }) }),
        el('button', { class: 'btn btn-blood', text: '🩸 Gọi Đêm trăng máu', onclick: () => this.send({ cmd: 'bloodMoon' }) }),
        el('button', { class: 'btn btn-boss', text: '👹 Gọi boss', onclick: () => this.send({ cmd: 'spawnBoss' }) }),
        this.closeBtn,
      ]),
      el('div', { class: 'section-title', text: 'Hầm ngục (thử nghiệm)' }),
      el('div', { class: 'row admin-dungeon' }, [
        el('button', { class: 'btn btn-small', text: '⛓ Mở cổng hầm ngục tại chỗ', onclick: () => this.send({ cmd: 'dungeonGate' }) }),
      ]),
      el('div', {
        class: 'hint',
        text: 'Mở một cổng hầm ngục (bậc 0) ngay chỗ bạn đứng ngoài thế giới, như vừa diệt một ổ quái. Không dùng được khi đang ở trong hầm ngục.',
      }),
      this.atlasTools(),
      el('div', { class: 'section-title', text: 'Đặt ngày (thử nghiệm)' }),
      el('div', { class: 'row admin-day' }, [
        el('span', { class: 'muted', text: 'Ngày' }),
        this.dayInput,
        el('button', { class: 'btn btn-small', text: '📅 Đặt ngày', onclick: setDay }),
      ]),
      el('div', { class: 'section-title', text: 'Kick người chơi' }),
      el('div', { class: 'row' }, [this.kickName, el('button', { class: 'btn btn-danger btn-small', text: 'Kick', onclick: kick })]),
      el('div', { class: 'section-title', text: 'Tặng vật phẩm' }),
      el('div', { class: 'row admin-give' }, [this.giveName, this.giveItem, this.giveQty, el('button', { class: 'btn btn-primary btn-small', text: '🎁 Tặng', onclick: give })]),
      this.progressionTools(),
      accountTools((cmd) => this.send(cmd)),
      this.regTools.root,
      this.resetTools.root,
    );
  }

  /** Atlas testing aids (2026-12-18): reveal the map, teleport to a tile, clear a lair at once. */
  private atlasTools(): HTMLElement {
    const tx = el('input', { type: 'number', min: 0, placeholder: 'x', class: 'qty-input', title: 'Ô x' });
    const ty = el('input', { type: 'number', min: 0, placeholder: 'y', class: 'qty-input', title: 'Ô y' });
    const lair = el('select', { class: 'admin-lair' });
    const fillLairs = () => {
      const keep = lair.value;
      const list = [...this.getLairs()].sort((a, b) => a.danger - b.danger || a.name.localeCompare(b.name));
      lair.replaceChildren(
        ...(list.length
          ? list.map((l) =>
              el('option', {
                value: l.id,
                text: `${'💀'.repeat(Math.max(1, l.danger))} ${l.name}${l.status === 'cleared' ? ' (đã dọn)' : ''} · ${Math.round(l.x)}, ${Math.round(l.y)}`,
              }),
            )
          : [el('option', { value: '', text: 'Chưa biết ổ nào (bấm 🗺 Mở hết bản đồ)' })]),
      );
      if (keep && list.some((l) => l.id === keep)) lair.value = keep;
    };
    lair.addEventListener('focus', fillLairs);
    lair.addEventListener('pointerdown', fillLairs);
    fillLairs();
    const teleport = () => {
      const x = Math.floor(Number(tx.value));
      const y = Math.floor(Number(ty.value));
      if (!tx.value || !ty.value || !Number.isFinite(x) || !Number.isFinite(y)) {
        toast('Nhập tọa độ x, y', 'error');
        return;
      }
      this.send({ cmd: 'teleport', x, y });
    };
    const toLair = () => {
      const l = [...this.getLairs()].find((v) => v.id === lair.value);
      if (l) this.send({ cmd: 'teleport', x: Math.round(l.x), y: Math.round(l.y) + 2 });
    };
    const clear = () => {
      if (!lair.value) {
        toast('Chọn một ổ quái', 'error');
        return;
      }
      this.send({ cmd: 'clearLair', id: lair.value });
    };
    return el('div', { class: 'admin-atlas' }, [
      el('div', { class: 'section-title', text: 'Bản đồ, ổ quái (thử nghiệm)' }),
      el('div', { class: 'row' }, [el('button', { class: 'btn btn-small', text: '🗺 Mở hết bản đồ', onclick: () => this.send({ cmd: 'revealMap' }) })]),
      el('div', { class: 'row admin-teleport' }, [
        el('span', { class: 'muted', text: 'Dịch chuyển tới ô' }),
        tx,
        ty,
        el('button', { class: 'btn btn-small', text: '✨ Đi', onclick: teleport }),
      ]),
      el('div', { class: 'row admin-lairs' }, [
        lair,
        el('button', { class: 'btn btn-small', text: '✨ Tới cửa ổ', onclick: toLair }),
        el('button', { class: 'btn btn-small btn-danger', text: '✔ Dọn ổ ngay', onclick: clear }),
      ]),
      el('div', { class: 'hint', text: 'Dọn ổ ngay: như vừa hoàn thành mục tiêu và hạ boss của ổ; bạn được tính là người góp sức (nhận rương thưởng ở cửa ổ), cổng hầm ngục mở.' }),
    ]);
  }

  /** Answer to AdminCommand inspect (S2C adminInspect). */
  showInspect(name: string, text: string): void {
    this.inspectOut.textContent = `🔎 ${name}\n${text}`;
  }

  /**
   * Progression tools (2026-12-18, tiered classes / skills / talents) on an ONLINE player by username or nickname:
   * set the class (line), the class rank, add mastery XP, set a skill level (0 removes), set a talent tier (also its base tier), add essence, reset
   * the awakening (class, rank, wheel), inspect (S2C adminInspect shows here).
   */
  private progressionTools(): HTMLElement {
    const name = el('input', { type: 'text', placeholder: 'Tên người chơi', maxLength: 32, autocomplete: 'off' });
    // Classes by line and stage; the box filters by name.
    const cls = el('select');
    const fillClasses = (q: string): void => {
      const want = q.trim().toLowerCase();
      cls.replaceChildren(
        ...BASIC_CLASSES.flatMap((b) =>
          ([1, 2, 3, 4] as const).map((st) => {
            const list = CLASS_IDS.map((id) => CLASSES[id]).filter((c) => c.line === CLASSES[b].line && c.stage === st && `${c.name} ${c.en} ${c.id}`.toLowerCase().includes(want));
            const g = el('optgroup', {}, list.map((c) => el('option', { value: c.id, text: `${c.icon} ${c.name}` })));
            g.label = `${CLASSES[b].name} · ${STAGE_NAMES[st]}`;
            return list.length ? g : null;
          }),
        ).filter((g) => g !== null),
      );
    };
    fillClasses('');
    const clsFind = el('input', { type: 'text', placeholder: 'Tìm lớp', autocomplete: 'off' });
    clsFind.addEventListener('input', () => fillClasses(clsFind.value));
    const asc = el('select', {}, BASIC_CLASSES.map((b) => {
      const g = el('optgroup', {}, ASCENSIONS.filter((a) => a.line === CLASSES[b].line).map((a) => el('option', { value: a.id, text: `${a.icon} ${a.title} (${STAGE_NAMES[a.stage]})` })));
      g.label = CLASSES[b].name;
      return g;
    }));
    const rank = el('select', {}, TIER_IDS.map((t) => el('option', { value: t, text: `Bậc lớp ${t}` })));
    const mastery = el('input', { type: 'number', min: 1, value: 1000, class: 'qty-input', title: 'XP thông thạo' });
    const skill = el('select', {}, SKILL_IDS.map((id) => el('option', { value: id, text: `${SKILLS[id].icon} ${SKILLS[id].name} (${SKILLS[id].tier}${SKILLS[id].tree === 'common' ? '' : ` · ${CLASSES[SKILLS[id].tree as ClassId].name}`})` })));
    const skillLv = el('input', { type: 'number', min: 0, max: SKILL_MAX_LEVEL, value: 1, class: 'qty-input', title: `Cấp 1–${SKILL_MAX_LEVEL}, 0 = xóa` });
    const talent = el('select', {}, TALENT_ORDER.map((id) => el('option', { value: id, text: `${TALENTS[id].icon} ${TALENTS[id].name}` })));
    const tier = el('select', {}, [...TIER_IDS.map((t) => el('option', { value: t, text: TIERS[t].name })), el('option', { value: '', text: '— Xóa' })]);
    const essence = el('input', { type: 'number', value: 10, class: 'qty-input', title: 'Số âm để bớt' });
    const smithLv = el('input', { type: 'number', min: 1, max: SMITH_MAX, value: 20, class: 'qty-input', title: `Cấp thợ rèn 1–${SMITH_MAX}` });
    const plan = el('select', {}, [
      el('option', { value: 'all', text: 'Mọi bản vẽ' }),
      ...EQ_FAMILIES.flatMap((f) => PLAN_TIERS.map((t) => el('option', { value: planId(f, t), text: `Bản vẽ ${PLAN_FAMILIES[f].name} · bậc ${t} ${EQ_TIERS[t].name}` }))),
    ]);
    const who = (): string | null => {
      const n = name.value.trim();
      if (!n) toast('Nhập tên người chơi', 'error');
      return n || null;
    };
    const run = (f: (n: string) => AdminCommand | null) => () => {
      const n = who();
      if (!n) return;
      const cmd = f(n);
      if (cmd) this.send(cmd);
    };
    for (const input of [name, clsFind, skillLv, essence, mastery, smithLv] as HTMLElement[]) {
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') input.blur();
      });
    }
    for (const sel of [cls, asc, rank, skill, talent, tier, plan]) sel.addEventListener('change', () => sel.blur());
    const btn = (text: string, onclick: () => void, extra = '') => el('button', { class: `btn btn-small ${extra}`, text, onclick });
    return el('div', { class: 'admin-prog' }, [
      el('div', { class: 'section-title', text: 'Lớp, kỹ năng, thiên phú, thợ rèn (người đang online)' }),
      el('div', { class: 'row' }, [
        name,
        btn('🔎 Xem', run((n) => ({ cmd: 'inspect', name: n }))),
        btn('✨ Cho thức tỉnh lại', run((n) => ({ cmd: 'resetWheel', name: n }))),
      ]),
      el('div', { class: 'row' }, [
        clsFind,
        cls,
        btn('🧬 Đặt lớp', run((n) => (cls.value ? { cmd: 'grantClass', name: n, cls: cls.value } : null)), 'btn-primary'),
      ]),
      el('div', { class: 'row' }, [
        asc,
        btn('🌟 Trao danh hiệu', run((n) => ({ cmd: 'grantAscension', name: n, asc: asc.value }))),
        btn('✅ Hoàn thành thử thách lớp', run((n) => ({ cmd: 'fillTrial', name: n }))),
      ]),
      el('div', { class: 'row' }, [
        rank,
        btn('🏅 Đặt bậc lớp', run((n) => ({ cmd: 'setRank', name: n, rank: rank.value as Tier }))),
        mastery,
        btn('📖 Thêm XP thông thạo', run((n) => {
          const xp = Math.floor(Number(mastery.value));
          if (!(xp > 0)) {
            toast('Nhập số XP lớn hơn 0', 'error');
            return null;
          }
          return { cmd: 'addMastery', name: n, xp };
        })),
      ]),
      el('div', { class: 'row' }, [
        skill,
        skillLv,
        btn('📃 Đặt cấp kỹ năng', run((n) => {
          const level = Math.floor(Number(skillLv.value));
          if (!(level >= 0 && level <= SKILL_MAX_LEVEL)) {
            toast(`Cấp kỹ năng từ 0 đến ${SKILL_MAX_LEVEL}`, 'error');
            return null;
          }
          return { cmd: 'grantSkill', name: n, skill: skill.value as SkillId, level };
        })),
      ]),
      el('div', { class: 'row' }, [
        talent,
        tier,
        btn('⭐ Đặt bậc thiên phú', run((n) => ({ cmd: 'grantTalent', name: n, talent: talent.value as TalentId, tier: (tier.value || null) as Tier | null }))),
      ]),
      el('div', { class: 'row' }, [
        essence,
        btn('✨ Thêm tinh hoa', run((n) => {
          const k = Math.trunc(Number(essence.value));
          if (!Number.isFinite(k) || k === 0) {
            toast('Nhập số tinh hoa (khác 0)', 'error');
            return null;
          }
          return { cmd: 'addEssence', name: n, n: k };
        })),
      ]),
      el('div', { class: 'row' }, [
        smithLv,
        btn('⚒ Đặt cấp thợ rèn', run((n) => {
          const level = Math.floor(Number(smithLv.value));
          if (!(level >= 1 && level <= SMITH_MAX)) {
            toast(`Cấp thợ rèn từ 1 đến ${SMITH_MAX}`, 'error');
            return null;
          }
          return { cmd: 'setSmith', name: n, level };
        })),
        plan,
        btn('📐 Dạy bản vẽ', run((n) => ({ cmd: 'givePlan', name: n, plan: plan.value as PlanId | 'all' }))),
      ]),
      el('div', { class: 'hint', text: 'Đặt lớp bỏ qua mọi điều kiện (chưa có bậc thì thành bậc F). Danh hiệu phải là bước kế tiếp của người đó. Thức tỉnh lại: về Người sống sót, mất lớp, bậc, thông thạo. Cuộn tiến hóa 📜, Cuộn kỹ năng 📃 và Mảnh kỹ năng 🧩 tặng ở mục "Tặng vật phẩm". Đặt cấp kỹ năng bỏ qua yêu cầu lớp và cấp; bậc thiên phú đặt cũng là bậc gốc.' }),
      this.inspectOut,
    ]);
  }

  /** S2C adminAccounts (agent T). */
  showAccounts(m: Extract<S2C, { t: 'adminAccounts' }>): void {
    this.regTools.update(m.mode, m.invites, m.pending);
  }

  show(): void {
    super.show();
    this.regTools.request();
  }

  update(s: Status): void {
    this.online.textContent = `👥 ${s.online} người`;
    this.autoClose.checked = !!s.autoClose;
  }

  hide(): void {
    super.hide();
    this.resetConfirm();
    this.resetTools.clear();
  }

  /** Two-step confirm (no blocking window.confirm, the game keeps running). */
  private onCloseWorld(): void {
    if (this.closeBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.send({ cmd: 'close' });
      return;
    }
    this.closeBtn.classList.add('confirm');
    this.closeBtn.textContent = '⚠ Bấm lần nữa để xác nhận đóng';
    this.confirmTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.confirmTimer);
    this.closeBtn.classList.remove('confirm');
    this.closeBtn.textContent = '🔒 Đóng thế giới';
  }
}

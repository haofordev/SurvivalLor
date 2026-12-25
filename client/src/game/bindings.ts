/**
 * The one mapping of keys and mouse buttons to game actions (combat rework 2026-12-23). Everything asks this module: input
 * handlers (actionOf, isDown), prompts and help (keyOf, withKeys), the key settings card (ui/hud/controls.ts).
 *
 * - A code is KeyboardEvent.code, or Mouse0 / Mouse1 / Mouse2 for the mouse buttons.
 * - An action may have several codes; only the first is changed by the player. One code never does two things: binding a used
 *   code swaps the two actions.
 * - Saved per account in localStorage (`wso_keys_<username>`), only what differs from the preset.
 * - Fixed: Enter chat, Escape close, 1-3 answers in a date scene, and R / X / mouse while placing furniture.
 */

export const ACTIONS = [
  'up', 'down', 'left', 'right', 'sprint',
  'attack', 'guard', 'dodge', 'art', 'skill1', 'skill2', 'skill3', 'skill4', 'skill5', 'bless',
  'interact', 'hot1', 'hot2', 'hot3', 'hot4', 'hot5', 'hot6', 'swap', 'repair',
  'inventory', 'build', 'character', 'skills', 'talents', 'map', 'quests', 'journal', 'bestiary', 'social', 'peoples', 'faith', 'players', 'town', 'market', 'shop', 'help',
] as const;
export type Action = (typeof ACTIONS)[number];
export type Preset = 'action' | 'classic';

export const ACTION_LABELS: Record<Action, string> = {
  up: 'Đi lên', down: 'Đi xuống', left: 'Sang trái', right: 'Sang phải', sprint: 'Chạy nhanh (giữ)',
  attack: 'Tấn công · giữ để tụ lực', guard: 'Đỡ đòn / lá chắn phép / ngắm bắn (giữ)', dodge: 'Lộn né',
  art: 'Kỹ năng vũ khí', skill1: 'Kỹ năng ô 1', skill2: 'Kỹ năng ô 2', skill3: 'Kỹ năng ô 3', skill4: 'Kỹ năng ô 4', skill5: 'Kỹ năng ô 5', bless: 'Phước lành của thần',
  interact: 'Tương tác · giữ để thu thập', hot1: 'Túi nhanh 1', hot2: 'Túi nhanh 2', hot3: 'Túi nhanh 3', hot4: 'Túi nhanh 4', hot5: 'Túi nhanh 5', hot6: 'Túi nhanh 6',
  swap: 'Đổi vũ khí', repair: 'Sửa công trình',
  inventory: 'Túi đồ', build: 'Xây dựng', character: 'Nhân vật', skills: 'Bảng kỹ năng', talents: 'Thiên phú', map: 'Bản đồ', quests: 'Sổ nhiệm vụ', journal: 'Nhật ký',
  bestiary: 'Sổ quái', social: 'Quan hệ', peoples: 'Các tộc', faith: 'Đức tin', players: 'Người chơi, tổ đội', town: 'Thị trấn', market: 'Chợ', shop: 'Thương nhân', help: 'Trợ giúp',
};
export const ACTION_GROUPS: { label: string; list: Action[] }[] = [
  { label: 'Di chuyển', list: ['up', 'down', 'left', 'right', 'sprint'] },
  { label: 'Chiến đấu', list: ['attack', 'guard', 'dodge', 'art', 'skill1', 'skill2', 'skill3', 'skill4', 'skill5', 'bless', 'swap'] },
  { label: 'Tương tác', list: ['interact', 'repair', 'hot1', 'hot2', 'hot3', 'hot4', 'hot5', 'hot6'] },
  { label: 'Bảng', list: ['inventory', 'build', 'character', 'skills', 'talents', 'map', 'quests', 'journal', 'bestiary', 'social', 'peoples', 'faith', 'players', 'town', 'market', 'shop', 'help'] },
];

type Map1 = Record<Action, readonly string[]>;
const COMMON = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], sprint: ['ShiftLeft', 'ShiftRight'],
  attack: ['Mouse0'], guard: ['Mouse2'], dodge: ['Space'], repair: ['KeyR'],
  inventory: ['KeyI', 'Tab'], build: ['KeyC'], character: ['KeyO'], skills: ['KeyJ'], talents: ['KeyT'], map: ['KeyM'], quests: ['KeyL'], journal: ['KeyN'],
  bestiary: ['KeyY'], social: ['KeyU'], peoples: ['Comma'], faith: ['Period'], bless: ['Backquote'], players: ['KeyP'], town: ['KeyG'], market: ['KeyK'], shop: ['KeyB'], help: ['KeyH'],
} as const;
export const PRESETS: Record<Preset, { name: string; map: Map1 }> = {
  action: {
    name: 'Hành động',
    map: {
      ...COMMON,
      art: ['KeyQ'], skill1: ['KeyE'], skill2: ['Digit1'], skill3: ['Digit2'], skill4: ['Digit3'], skill5: ['Digit4'],
      interact: ['KeyF'], swap: ['KeyX'],
      hot1: ['Digit5'], hot2: ['Digit6'], hot3: ['Digit7'], hot4: ['Digit8'], hot5: ['Digit9'], hot6: ['Digit0'],
    },
  },
  classic: {
    name: 'Kiểu cũ',
    map: {
      ...COMMON,
      art: ['KeyF'], skill1: ['KeyQ'], skill2: ['KeyZ'], skill3: ['KeyX'], skill4: ['KeyV'], skill5: ['Digit7'],
      interact: ['KeyE'], swap: ['Digit8'],
      hot1: ['Digit1'], hot2: ['Digit2'], hot3: ['Digit3'], hot4: ['Digit4'], hot5: ['Digit5'], hot6: ['Digit6'],
    },
  },
};
/** Codes no action may take. */
const FIXED = new Set(['Enter', 'NumpadEnter', 'Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight']);

let preset: Preset = 'action';
let own: Partial<Record<Action, string>> = {};
let codes = new Map<Action, readonly string[]>();
let byCode = new Map<string, Action>();
let storeKey = '';
const listeners = new Set<() => void>();

function rebuild(): void {
  codes = new Map();
  byCode = new Map();
  for (const a of ACTIONS) {
    const base = PRESETS[preset].map[a];
    codes.set(a, own[a] ? [own[a], ...base.slice(1)] : base);
  }
  // First codes win over the spare ones (arrows, right Shift, Tab).
  for (const a of ACTIONS) byCode.set(codes.get(a)![0], a);
  for (const a of ACTIONS) for (const c of codes.get(a)!.slice(1)) if (!byCode.has(c)) byCode.set(c, a);
}
rebuild();

function changed(): void {
  rebuild();
  if (storeKey) {
    try {
      localStorage.setItem(storeKey, JSON.stringify({ preset, own }));
    } catch {
      // storage unavailable: lasts for this session
    }
  }
  for (const fn of listeners) fn();
}

export function loadBindings(username: string): void {
  storeKey = `wso_keys_${username}`;
  preset = 'action';
  own = {};
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey) ?? 'null') as { preset?: unknown; own?: Record<string, unknown> } | null;
    if (raw?.preset === 'classic') preset = 'classic';
    const used = new Set<string>();
    for (const a of ACTIONS) {
      const c = raw?.own?.[a];
      if (typeof c !== 'string' || !c || FIXED.has(c) || used.has(c)) continue;
      used.add(c);
      own[a] = c;
    }
  } catch {
    own = {};
  }
  // A saved mapping that leaves two actions on one key (edited by hand, a new action): back to the preset.
  if (new Set(ACTIONS.map((a) => own[a] ?? PRESETS[preset].map[a][0])).size < ACTIONS.length) own = {};
  rebuild();
  for (const fn of listeners) fn();
}

export function currentPreset(): Preset {
  return preset;
}
export function setPreset(p: Preset): void {
  preset = p;
  own = {};
  changed();
}
export function isCustom(a: Action): boolean {
  return own[a] !== undefined;
}
/** Binds `code` to `a`. The action that had it gets the old code of `a` (returned); 'fixed' = this code cannot be used. */
export function bind(a: Action, code: string): Action | 'fixed' | null {
  if (FIXED.has(code)) return 'fixed';
  const old = codes.get(a)![0];
  if (old === code) return null;
  const other = ACTIONS.find((o) => o !== a && codes.get(o)![0] === code) ?? null;
  const put = (x: Action, c: string): void => {
    if (PRESETS[preset].map[x][0] === c) delete own[x];
    else own[x] = c;
  };
  put(a, code);
  if (other) put(other, old);
  changed();
  return other;
}
/** Calls fn on every change; returns the unsubscribe. */
export function onBindings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function actionOf(code: string): Action | null {
  return byCode.get(code) ?? null;
}
/** Is a key or button of `a` in the set of pressed codes? */
export function isDown(pressed: ReadonlySet<string>, a: Action): boolean {
  for (const c of codes.get(a)!) if (pressed.has(c) && byCode.get(c) === a) return true;
  return false;
}
export function codeOf(a: Action): string {
  return codes.get(a)![0];
}

const NAMES: Record<string, string> = {
  Space: 'Cách', Mouse0: 'Chuột trái', Mouse1: 'Chuột giữa', Mouse2: 'Chuột phải', Mouse3: 'Chuột 4', Mouse4: 'Chuột 5',
  ShiftLeft: 'Shift', ShiftRight: 'Shift phải', ControlLeft: 'Ctrl', ControlRight: 'Ctrl phải', AltLeft: 'Alt', AltRight: 'Alt phải', CapsLock: 'Caps', Tab: 'Tab',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backspace: '⌫',
};
export function codeName(code: string): string {
  return NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
/** Touch screens have buttons instead of keys (touch.ts turns this on): texts name the button. */
const TOUCH_NAMES: Partial<Record<Action, string>> = {
  attack: '⚔️', guard: '🛡️', dodge: '💨', interact: '✋', repair: '🔧', sprint: '🏃', map: '🗺', inventory: '🎒',
};
let touchNames = false;
export function setTouchNames(on: boolean): void {
  touchNames = on;
}
/** Name of the key bound to `a`, for texts. */
export function keyOf(a: Action): string {
  return (touchNames && TOUCH_NAMES[a]) || codeName(codeOf(a));
}
/** The same in at most a few characters, for corners of HUD slots. */
export function keyShort(a: Action): string {
  if (touchNames) return '';
  const c = codeOf(a);
  return c === 'Mouse0' ? 'LMB' : c === 'Mouse2' ? 'RMB' : c === 'Mouse1' ? 'MMB' : c === 'Space' ? '␣' : codeName(c).slice(0, 5);
}
export const HOT_ACTIONS: readonly Action[] = ['hot1', 'hot2', 'hot3', 'hot4', 'hot5', 'hot6'];
export const SKILL_ACTIONS: readonly Action[] = ['skill1', 'skill2', 'skill3', 'skill4', 'skill5'];

/** Texts from shared/ and the server name keys as [[action]]: the player's own key goes there. */
export function withKeys(text: string): string {
  return text.includes('[[') ? text.replace(/\[\[(\w+)\]\]/g, (all, a: string) => (codes.has(a as Action) ? keyOf(a as Action) : all)) : text;
}

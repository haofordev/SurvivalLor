/**
 * Lifecycle UI (agent T, 2026-12-18; shared/lifecycle.ts): the permadeath screen (S2C death → "Bắt đầu lại" sends
 * C2S respawn, the server makes a new character and a new welcome rebuilds the game) and the night raid report
 * panel (S2C raidReport, "🛡️ Báo cáo đêm N"). Both are overlays on the game stage, gone with the Game.
 */
import './lifecycle.css';
import { BUILDINGS, MONSTERS, type BuildingType, type DeathInfo, type MonsterKind, type RaidReport } from '../../../shared/index';
import { el } from '../util/dom';

let deathRoot: HTMLElement | null = null;

/** Shows (or refreshes) the death screen on `stage`. */
export function showDeathScreen(stage: HTMLElement, info: DeathInfo, restart: () => void): void {
  deathRoot?.remove();
  const btn = el('button', {
    class: 'btn btn-primary btn-big',
    text: '🌱 Bắt đầu lại',
    onclick: () => {
      btn.disabled = true;
      btn.textContent = 'Đang tạo nhân vật mới…';
      restart();
      window.setTimeout(() => {
        btn.disabled = false;
        btn.textContent = '🌱 Bắt đầu lại';
      }, 4000);
    },
  });
  const stat = (label: string, value: string) => el('div', { class: 'death-stat' }, [el('span', { class: 'muted', text: label }), el('b', { text: value })]);
  const root = el('div', { class: 'death-screen' }, [
    el('div', { class: 'death-card' }, [
      el('div', { class: 'death-skull', text: '💀' }),
      el('div', { class: 'death-title', text: 'Bạn đã chết' }),
      el('div', { class: 'death-cause', text: `Bởi: ${info.cause}` }),
      el('div', { class: 'death-stats' }, [
        stat('Chết ở ngày', String(info.day)),
        stat('Sống sót', `${info.days} ngày`),
        stat('Cấp đạt được', String(info.level)),
        stat('Quái đã hạ', String(info.kills)),
      ]),
      el('div', { class: 'death-best' }, [
        el('span', { text: `Mạng thứ ${info.lives}` }),
        el('span', { text: `· Kỷ lục: ${info.bestDays} ngày, cấp ${info.bestLevel}` }),
      ]),
      el('div', { class: 'death-note muted', text: 'Chết là mất hết: cấp, đồ, nhà, lớp, kỹ năng. Tài khoản và biệt danh vẫn giữ. Nhân vật mới bắt đầu ở một nơi mới.' }),
      btn,
    ]),
  ]);
  // Keep game input (clicks, keys) away while the screen is up.
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  deathRoot = root;
  stage.append(root);
}

function kindList(map: Partial<Record<MonsterKind, number>>): string {
  const parts = (Object.entries(map) as [MonsterKind, number][]).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${MONSTERS[k]?.name ?? k}`);
  return parts.length ? parts.join(', ') : 'không rõ';
}

function buildingList(map: Partial<Record<BuildingType, number>>): string {
  const parts = (Object.entries(map) as [BuildingType, number][])
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `${n} ${BUILDINGS[t]?.icon ?? ''} ${BUILDINGS[t]?.name ?? t}`.replace('  ', ' '));
  return parts.join(', ');
}

function reportCard(r: RaidReport): HTMLElement {
  const destroyed = buildingList(r.destroyed);
  const row = (icon: string, text: string, cls = '') => el('div', { class: `raid-row ${cls}` }, [el('span', { class: 'raid-icon', text: icon }), el('span', { text })]);
  return el('div', { class: 'raid-card' }, [
    el('div', { class: 'raid-title', text: `🛡️ Báo cáo đêm ${r.day}` }),
    row('🧟', `Kẻ tấn công: ${kindList(r.attackers)}`),
    row('💥', `${r.hits} đòn vào nhà · ${r.damaged} công trình bị hư`),
    destroyed ? row('🔥', `Bị phá: ${destroyed}`, 'bad') : row('✅', 'Không công trình nào bị phá', 'good'),
    row('⚔', r.killed ? `Hạ ${r.killed} con: ${r.killers.map((k) => `${k.name} ${k.n}`).join(', ')}` : 'Không con nào bị hạ'),
    r.offline ? row('🌙', 'Lúc không ai trong nhà online, công trình được giữ lại ít nhất 25% độ bền', 'muted') : null,
  ]);
}

let raidRoot: HTMLElement | null = null;

/** Shows the raid report panel (several reports stack, newest last). */
export function showRaidReports(stage: HTMLElement, reports: RaidReport[]): void {
  if (!reports.length) return;
  const list = raidRoot?.isConnected ? raidRoot.querySelector('.raid-list') : null;
  if (list) {
    for (const r of reports) list.append(reportCard(r));
    return;
  }
  const close = () => {
    root.remove();
    raidRoot = null;
  };
  const root = el('div', { class: 'raid-report' }, [
    el('div', { class: 'raid-list' }, reports.map(reportCard)),
    el('button', { class: 'btn btn-small', text: 'Đã xem', onclick: close }),
  ]);
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  raidRoot = root;
  stage.append(root);
}

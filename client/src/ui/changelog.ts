/**
 * "📰 Có gì mới" panel (survival 2026-12-18): shows the repo root CHANGELOG.md (bundled by Vite as raw text).
 * Format: `## <ngày> · <tên bản>` per version, `### ` subheadings, `- ` bullets with **bold**. Text before the first
 * `## ` (the file's own instructions) is skipped. The game opens it once when the top heading differs from
 * localStorage 'wso_changelog_seen'.
 */
import CHANGELOG from '../../../CHANGELOG.md?raw';
import { el } from '../util/dom';
import { readPref, writePref } from '../util/session';
import { Panel } from './panel';
import './survival.css';

const SEEN_KEY = 'wso_changelog_seen';

interface Version {
  title: string;
  lines: { kind: 'h3' | 'li' | 'p'; text: string }[];
}

function parse(md: string): Version[] {
  const out: Version[] = [];
  let cur: Version | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (line.startsWith('## ')) {
      cur = { title: line.slice(3).trim(), lines: [] };
      out.push(cur);
      continue;
    }
    if (!cur || !line.trim()) continue;
    if (line.startsWith('### ')) cur.lines.push({ kind: 'h3', text: line.slice(4).trim() });
    else if (/^\s*[-*] /.test(line)) cur.lines.push({ kind: 'li', text: line.replace(/^\s*[-*] /, '') });
    else cur.lines.push({ kind: 'p', text: line.trim() });
  }
  return out;
}

/** Text with **bold** and `code` spans. */
function inline(text: string): Node[] {
  const nodes: Node[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(document.createTextNode(text.slice(last, m.index)));
    nodes.push(m[1] !== undefined ? el('b', { text: m[1] }) : el('code', { text: m[2] }));
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)));
  return nodes;
}

const VERSIONS = parse(CHANGELOG);

/** Heading of the newest version ('' when the file has none). */
export function latestVersion(): string {
  return VERSIONS[0]?.title ?? '';
}

/** The newest version was not shown on this browser yet. */
export function changelogUnseen(): boolean {
  const top = latestVersion();
  return !!top && readPref(SEEN_KEY) !== top;
}

export class ChangelogPanel extends Panel {
  constructor(
    onClose: () => void,
    private readonly onSeen: () => void,
  ) {
    super('📰 Có gì mới', 'panel-changelog', onClose);
    const box = el('div', { class: 'changelog' });
    VERSIONS.forEach((v, i) => {
      const sec = el('div', { class: `cl-version${i === 0 ? ' latest' : ''}` }, [el('div', { class: 'cl-title' }, [i === 0 ? el('span', { class: 'cl-new', text: 'MỚI' }) : null, v.title])]);
      let ul: HTMLElement | null = null;
      for (const l of v.lines) {
        if (l.kind === 'li') {
          if (!ul) {
            ul = el('ul', { class: 'cl-list' });
            sec.append(ul);
          }
          ul.append(el('li', {}, inline(l.text)));
          continue;
        }
        ul = null;
        sec.append(el(l.kind === 'h3' ? 'div' : 'p', { class: l.kind === 'h3' ? 'cl-sub' : 'cl-p' }, inline(l.text)));
      }
      box.append(sec);
    });
    if (!VERSIONS.length) box.append(el('div', { class: 'muted', text: 'Chưa có ghi chú cập nhật.' }));
    this.body.append(box);
  }

  override show(): void {
    super.show();
    const top = latestVersion();
    if (top) writePref(SEEN_KEY, top);
    this.onSeen();
  }
}

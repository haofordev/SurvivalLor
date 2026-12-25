/**
 * Atlas UI entry points (2026-12-18, atlas.ts): the big map (M), the NPC dialog, the quest log (L), lore notes, the
 * "📍 Khám phá" card and lair cards. Owned by C2 (client UI); Game.ts (C1) calls these.
 *
 * WIRING (Game.ts, once in the constructor, after `this.minimap` exists):
 *   const atlasHost: AtlasHost = {
 *     send, me: () => this.me, closePanels: () => this.closePanels(),
 *     openPanel: (name) => { this.closePanels(); this.panels[name].show(); },   // must OPEN (not toggle)
 *   };
 *   this.panels = { ..., ...atlasPanels(this, atlasHost) };   // adds 'npc', 'quests', 'lore' (Esc closes them)
 * and add 'npc' | 'quests' | 'lore' to PanelName (allowed while !canAct, like 'map'). The HUD menu now has a
 * 'quests' button (MenuId 'quests' → togglePanel('quests')).
 * From the S2C handlers: onNpcDialog(this, msg), onQuests(this, msg.list), onLore(this, msg), onLocationFound(this, msg),
 * onLairEvent(this, msg.lair) (also for every lair of welcome / locationFound is fine: it only reacts to changes).
 * Keys: M → openMap(this), L → openQuestLog(this).
 *
 * `game` is the Game: atlasUi reads `atlas` (ClientAtlas, `version` bumped on every change) and `self` (position).
 * It never writes game.atlas; it keeps its own copy of the last quest list.
 */
import { setGuide } from '../game/guide';
import { REGIONS } from '../../../shared/index';
import type { BridgeState, C2S, LairState, CityDecor, LayerLink, MapLocation, NoteState, NpcLive, NpcState, QuestView, S2C, SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { LorePanel, rememberLore } from './lore';
import { storeLayer } from './map/layerData';
import type { MapLayerMsg } from './map/layerData';
import { minimapOf, questMarkPos } from './minimap';
import { NpcPanel } from './npc';
import type { Panel } from './panel';
import { QuestLogPanel, turnInName } from './quests';
import { toast } from './toast';
import './atlas.css';

/** game.atlas (C1 keeps it; `version` bumps on every change). */
export interface ClientAtlas {
  regions: string;
  cellsW: number;
  cellsH: number;
  explored: Uint8Array;
  locations: Map<string, MapLocation>;
  lairs: Map<string, LairState>;
  npcs: Map<string, NpcState>;
  bridges: Map<string, BridgeState>;
  notes: Map<string, NoteState>;
  /** Known links of this layer (layers.ts). */
  links?: Map<string, LayerLink>;
  /** Street furniture outside the known cities (welcome.decor). */
  decor?: CityDecor[];
  quests: QuestView[];
  version: number;
}

/** What atlasUi needs from Game (pass once to atlasPanels). */
export interface AtlasHost {
  send(m: C2S): void;
  me(): SelfState;
  /** Live hp / activity of an NPC in view (npcAi.ts); null = not in view. */
  npcLive?(id: string): NpcLive | null;
  /** Close every open panel. */
  closePanels(): void;
  /**
   * Show one of Game's own panels (closing the others): 'shop' (trader),
   * 'map' (the big map, Minimap.panel). Must open, not toggle off, an open panel.
   */
  openPanel(name: 'shop' | 'map'): void;
  /** World night now (dates under the stars). */
  night(): boolean;
  /** The class tree, on one class or ascension. */
  openTree(id?: string): void;
  /** The rented NPC workshop's crafting panel (SelfState.workshop); `soon` = opens once the server confirms. */
  openWorkshop(soon?: string): void;
  /** Own party's quests (null = no party) and the party tab. */
  partyQuests(): { n: number; running: string | null } | null;
  openParty(): void;
  /** The smith NPC's window: repair, forge, upgrade (ui/smith.ts). */
  openSmith(npc: string, name: string): void;
}

export type AtlasGame = object & { readonly atlas?: ClientAtlas | null; readonly self?: { x: number; y: number } };

export type NpcDialogMsg = Extract<S2C, { t: 'npcDialog' }>;
export type LoreMsg = Extract<S2C, { t: 'lore' }>;
export type LocationFoundMsg = Extract<S2C, { t: 'locationFound' }>;

interface UiState {
  host: AtlasHost | null;
  npc: NpcPanel | null;
  quests: QuestLogPanel | null;
  lore: LorePanel | null;
  questList: QuestView[] | null;
  /** Lair id → claimable last seen (card when it turns true). */
  claim: Map<string, boolean>;
  /** Quest id → status last seen (card when it turns ready). */
  qStatus: Map<string, string>;
}
const states = new WeakMap<object, UiState>();
function st(game: object): UiState {
  let s = states.get(game);
  if (!s) {
    s = { host: null, npc: null, quests: null, lore: null, questList: null, claim: new Map(), qStatus: new Map() };
    states.set(game, s);
  }
  return s;
}

function questsOf(game: AtlasGame): QuestView[] {
  return st(game).questList ?? game.atlas?.quests ?? [];
}

/** Panels to merge into Game.panels: npc dialog, quest log, lore reader. */
export function atlasPanels(game: AtlasGame, host: AtlasHost): { npc: Panel; quests: Panel; lore: Panel } {
  const s = st(game);
  s.host = host;
  const close = () => host.closePanels();
  s.npc = new NpcPanel(
    {
      me: () => host.me(),
      live: (id) => host.npcLive?.(id) ?? null,
      help: (id) => host.send({ t: 'npcHelp', id }),
      accept: (id) => host.send({ t: 'questAccept', id }),
      turnIn: (id) => host.send({ t: 'questTurnIn', id }),
      service: (npc, id) => {
        if (id === 'shop') host.openPanel('shop');
        else if (id === 'smith') {
          host.openSmith(npc, game.atlas?.npcs.get(npc)?.name ?? 'Thợ rèn');
        } else {
          if (id === 'workshop') host.openWorkshop(npc);
          host.send({ t: 'npcService', npc, service: id });
        }
      },
      send: (m) => host.send(m),
      night: () => host.night(),
      openTree: (id) => host.openTree(id),
      openWorkshop: () => host.openWorkshop(),
      partyQuests: () => host.partyQuests(),
      openParty: () => host.openParty(),
    },
    close,
  );
  s.quests = new QuestLogPanel(
    {
      me: () => host.me(),
      quests: () => questsOf(game),
      markPos: (q) => (game.atlas ? questMarkPos(q, game.atlas) : q.tx !== undefined && q.ty !== undefined ? { x: q.tx, y: q.ty } : null),
      showOnMap: (x, y) => openMap(game, { x, y }),
      abandon: (id) => host.send({ t: 'questAbandon', id }),
    },
    close,
  );
  s.lore = new LorePanel(close);
  const mm = minimapOf(game);
  if (mm) mm.send = (m) => host.send(m);
  return { npc: s.npc, quests: s.quests, lore: s.lore };
}

/** Make sure a panel is in the DOM even if Game did not put it in its panels record. */
function attach(p: Panel): void {
  if (p.root.isConnected) return;
  (document.querySelector('.game-stage .panels') ?? document.body).append(p.root);
}

function showPanel(game: object, p: Panel | null): void {
  if (!p) return;
  attach(p);
  st(game).host?.closePanels();
  p.show();
}

export function onNpcDialog(game: AtlasGame, msg: NpcDialogMsg): void {
  const s = st(game);
  if (!s.npc) return;
  s.npc.setDialog(msg);
  if (s.npc.isOpen) s.npc.refresh(true);
  else showPanel(game, s.npc);
}

export function onQuests(game: AtlasGame, list: QuestView[]): void {
  const s = st(game);
  const first = s.questList === null;
  s.questList = list;
  for (const q of list) {
    const was = s.qStatus.get(q.id);
    s.qStatus.set(q.id, q.status);
    if (first || was === q.status) continue;
    if (q.status === 'ready') showCard(`✔ Xong nhiệm vụ: ${q.title}`, `Gặp ${turnInName(q)} để nhận thưởng`, 'quest');
    else if (q.status === 'active' && was === 'offer') showCard(`📜 Nhận nhiệm vụ: ${q.title}`, '[[quests]]: sổ nhiệm vụ', 'quest');
  }
  s.quests?.refresh(true);
  s.npc?.refresh(true);
}

export function onLore(game: AtlasGame, msg: LoreMsg): void {
  rememberLore(msg.id, msg.title, msg.text);
  const s = st(game);
  if (!s.lore) return;
  attach(s.lore);
  st(game).host?.closePanels();
  s.lore.openNote(msg.title, msg.text);
}

export function onLocationFound(game: AtlasGame, msg: LocationFoundMsg): void {
  void game;
  const l = msg.loc;
  const rg = REGIONS[l.region];
  showCard(`📍 Khám phá: ${l.name}`, `${rg ? `${rg.icon} ${rg.name}` : ''}${msg.by ? ` · ${msg.by} ${msg.guide ? 'chỉ đường' : 'tìm thấy'}` : ''}${msg.guide ? ' · đi theo mũi tên 📍' : ''}`, 'found');
  if (msg.guide) setGuide(l);
  for (const lr of msg.lairs ?? []) onLairEvent(game, lr);
}

export function onLairEvent(game: AtlasGame, lair: LairState): void {
  const s = st(game);
  const was = s.claim.get(lair.id);
  const now = !!lair.claimable;
  s.claim.set(lair.id, now);
  if (now && was === false) showCard(`🎁 Phần thưởng ổ quái đang chờ bạn`, `ở cửa ${lair.name} ([[interact]] để nhận)`, 'claim');
}

/** S2C mapLayer: the map of a layer the player is not on. */
export function onMapLayer(game: AtlasGame, m: MapLayerMsg): void {
  storeLayer(m, minimapOf(game)?.live.layer ?? null);
}

export function openQuestLog(game: AtlasGame): void {
  const s = st(game);
  if (!s.quests) return;
  if (s.quests.isOpen) {
    s.host?.closePanels();
    if (s.quests.isOpen) s.quests.hide();
    return;
  }
  showPanel(game, s.quests);
}

/** M: toggles the big map; with `center` (quest log 📍) it opens centered on that tile. */
export function openMap(game: AtlasGame, center?: { x: number; y: number }): void {
  const mm = minimapOf(game);
  if (!mm) return;
  if (mm.indoors) {
    toast('🗺️ Ra ngoài rồi mở bản đồ', 'error', 2000);
    return;
  }
  const host = st(game).host;
  if (mm.panel.isOpen && !center) {
    if (host) host.closePanels();
    else mm.panel.hide();
    return;
  }
  if (host) host.openPanel('map');
  else {
    attach(mm.panel);
    mm.panel.show();
  }
  if (!mm.panel.isOpen) mm.panel.show();
  if (center) mm.panel.focus(center.x, center.y);
}

// ---------------------------------------------------------------- slide-in cards (not toasts)

let cardRoot: HTMLElement | null = null;
const CARD_MS = 4200;

function cardsRoot(): HTMLElement {
  const host = document.querySelector('.game') ?? document.body;
  if (!cardRoot || !cardRoot.isConnected || cardRoot.parentElement !== host) {
    cardRoot?.remove();
    cardRoot = el('div', { class: 'atlas-cards' });
    host.append(cardRoot);
  }
  return cardRoot;
}

/** A small card sliding in under the top bar ("📍 Khám phá: …"). Same text twice in a row merges. */
export function showCard(title: string, sub: string, kind: 'found' | 'claim' | 'quest'): void {
  const root = cardsRoot();
  for (const c of Array.from(root.children) as HTMLElement[]) if (c.dataset.title === title) c.remove();
  const node = el('div', { class: `atlas-card atlas-card-${kind}` }, [el('div', { class: 'atlas-card-title', text: title }), sub ? el('div', { class: 'atlas-card-sub', text: sub }) : null]);
  node.dataset.title = title;
  root.append(node);
  while (root.children.length > 3) root.firstElementChild?.remove();
  requestAnimationFrame(() => node.classList.add('show'));
  window.setTimeout(() => {
    node.classList.remove('show');
    node.classList.add('hide');
    window.setTimeout(() => node.remove(), 400);
  }, CARD_MS);
}

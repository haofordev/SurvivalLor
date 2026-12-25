/**
 * App flow: login → connect → waiting room (world closed) ⇄ game (after `welcome`).
 * Owns the socket and the reconnect policy; routes S2C messages to the current screen.
 */
import './style.css';
import { CloseCode } from '../../shared/index';
import type { C2S, S2C } from '../../shared/index';
import { Game, type Status } from './game/Game';
import { GameSocket } from './net/socket';
import { LoginScreen, type LoginResult } from './screens/login';
import { NoticeScreen, type NoticeButton } from './screens/notice';
import { WaitingScreen } from './screens/waiting';
import { clearBanners, mountBanner, showBanner } from './ui/banner';
import { ChatStore } from './ui/chat';
import { perfOverlay } from './ui/perf';
import { roomFade } from './ui/roomFade';
import { mountToasts, toast } from './ui/toast';
import { clearSession, clearToken, getToken, getUsername, saveSession } from './util/session';

const RETRY_DELAYS_MS = [1000, 2000, 5000];
const PING_INTERVAL_MS = 2000;

class App {
  private readonly root: HTMLElement;
  private readonly chat = new ChatStore();
  private sock: GameSocket | null = null;
  private status: Status | null = null;
  private game: Game | null = null;
  private waiting: WaitingScreen | null = null;
  private login: LoginScreen | null = null;
  private notice: NoticeScreen | null = null;
  private overlay: NoticeScreen | null = null;
  private kickReason = '';
  private retries = 0;
  private retryTimer = 0;
  private ping: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  start(): void {
    mountToasts(document.body);
    mountBanner(document.body);
    window.setInterval(() => {
      if (this.sock?.isOpen) this.sock.send({ t: 'ping', n: Math.round(performance.now()) });
    }, PING_INTERVAL_MS);
    if (getToken()) this.connect();
    else this.showLogin();
  }

  private readonly send = (msg: C2S): void => {
    this.sock?.send(msg);
  };

  // ---------------------------------------------------------------- screens

  private teardown(): void {
    this.game?.destroy();
    this.game = null;
    this.waiting?.destroy();
    this.waiting = null;
    this.login?.destroy();
    this.login = null;
    this.notice?.destroy();
    this.notice = null;
    this.hideOverlay();
    clearBanners();
  }

  private showLogin(message?: string): void {
    perfOverlay.close();
    this.teardown();
    this.login = new LoginScreen(this.root, {
      message,
      username: getUsername() ?? '',
      onSuccess: (res: LoginResult) => {
        saveSession(res.token, res.username);
        this.login?.destroy();
        this.login = null;
        this.connect();
      },
    });
  }

  private showNotice(message: string, buttons: NoticeButton[] = [], spinner = false): void {
    this.teardown();
    this.notice = new NoticeScreen(this.root, message, buttons, { spinner });
  }

  private showOverlay(message: string): void {
    this.hideOverlay();
    this.overlay = new NoticeScreen(this.root, message, [{ label: 'Đăng xuất', onClick: () => this.logout() }], { overlay: true, spinner: true });
    this.game?.setPaused(true);
  }

  private hideOverlay(): void {
    this.overlay?.destroy();
    this.overlay = null;
    this.game?.setPaused(false);
  }

  private showWaiting(s: Status): void {
    if (!this.waiting) {
      this.teardown();
      this.waiting = new WaitingScreen(this.root, { chat: this.chat, send: this.send, logout: () => this.logout() });
    }
    this.waiting.update(s);
  }

  private enterGame(w: Extract<S2C, { t: 'welcome' }>): void {
    // Through a door (interiors.ts): dark while the maps are swapped; what the server does not send again is carried over.
    const door = !!this.game && (!!w.interior || !!this.game.world.room);
    const carry = this.game?.carry();
    // Another layer or the first picture: the ground is painted behind the same fade.
    roomFade.cut(door ? (w.interior?.name ?? '') : '');
    this.teardown();
    const status: Status = this.status ?? {
      t: 'status',
      username: getUsername() ?? '',
      isAdmin: false,
      open: true,
      adminOnline: false,
      online: 0,
    };
    this.game = new Game(this.root, w, {
      send: this.send,
      chat: this.chat,
      status,
      getPing: () => this.ping,
      getReceived: () => this.sock?.received ?? 0,
      logout: () => this.logout(),
    }, carry);
    const game = this.game;
    roomFade.in(() => game.renderer.settled);
    perfOverlay.attach(game.perfSource());
  }

  private logout(): void {
    window.clearTimeout(this.retryTimer);
    this.sock?.close();
    this.sock = null;
    this.status = null;
    this.ping = null;
    this.chat.clear();
    clearSession();
    this.showLogin();
  }

  // ---------------------------------------------------------------- connection

  private connect(): void {
    window.clearTimeout(this.retryTimer);
    const token = getToken();
    if (!token) {
      this.showLogin();
      return;
    }
    this.sock?.close();
    if (!this.game && !this.waiting) this.showNotice('Đang kết nối…', [], true);
    this.kickReason = '';
    this.sock = new GameSocket(token, {
      onOpen: () => {},
      onMessage: (m) => this.onMessage(m),
      onClose: (code) => this.onClose(code),
    });
  }

  private scheduleReconnect(): void {
    const delay = RETRY_DELAYS_MS[Math.min(this.retries, RETRY_DELAYS_MS.length - 1)];
    this.retries++;
    const msg = 'Mất kết nối, đang thử lại…';
    if (this.game || this.waiting) this.showOverlay(msg);
    else this.showNotice(msg, [{ label: 'Đăng xuất', onClick: () => this.logout() }], true);
    this.retryTimer = window.setTimeout(() => this.connect(), delay);
  }

  private onClose(code: number): void {
    this.sock = null;
    this.ping = null;
    switch (code) {
      case CloseCode.InvalidToken:
        clearToken();
        this.showLogin('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
        break;
      case CloseCode.Kicked:
        clearToken();
        this.showLogin(`Bạn đã bị kick: ${this.kickReason || 'không rõ lý do'}`);
        break;
      case CloseCode.Replaced:
        this.showNotice('Tài khoản đang được dùng ở nơi khác', [
          { label: 'Kết nối lại tại đây', onClick: () => this.connect(), primary: true },
          { label: 'Đăng xuất', onClick: () => this.logout() },
        ]);
        break;
      default:
        this.scheduleReconnect();
    }
  }

  private onMessage(m: S2C): void {
    switch (m.t) {
      case 'status':
        this.retries = 0;
        this.status = m;
        this.hideOverlay();
        if (m.open) {
          // `welcome` follows (or we are already playing).
          if (this.game) this.game.onStatus(m);
          else this.showNotice('Đang vào thế giới…', [], true);
        } else {
          this.showWaiting(m);
        }
        break;
      case 'welcome':
        this.retries = 0;
        this.enterGame(m);
        break;
      case 'chat':
        this.chat.add({ from: m.from, text: m.text, system: !!m.system, channel: m.channel ?? 'all' });
        break;
      case 'toast':
        toast(m.text, m.level ?? 'info');
        break;
      case 'banner':
        showBanner(m.kind, m.text, m.sub);
        break;
      case 'kicked':
        this.kickReason = m.reason;
        break;
      case 'pong':
        this.ping = Math.max(0, Math.round(performance.now() - m.n));
        break;
      case 'sd':
      case 'ground':
        break; // net/socket.ts
      case 'perf':
        perfOverlay.onServer(m.v);
        break;
      default:
        // world state, chests, market, town, landmarks (+ landmarkGone), dungeon floor updates (a map switch is a
        // new `welcome`, handled above: enterGame builds a fresh Game for the dungeon floor or the open world)
        this.game?.handle(m);
    }
  }
}

const appRoot = document.getElementById('app');
if (appRoot) new App(appRoot).start();

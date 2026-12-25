/**
 * Thin WebSocket wrapper: JSON frames typed by the shared protocol. Reconnect policy lives in main.ts.
 * It asks for the lean protocol (shared/streaming.ts) and turns it back: `sd` differences become whole `snap` messages, ground chunks go
 * to the ground store, and what the server sends once per connection is put back into later welcomes.
 */
import { LeanStatics, SnapDecoder } from '../../../shared/index';
import type { C2S, S2C } from '../../../shared/index';
import { newGround } from '../game/groundStore';

export interface SocketHandlers {
  onOpen(): void;
  onMessage(msg: S2C): void;
  /** Called once when the socket closes by itself (not after close()). */
  onClose(code: number): void;
}

export class GameSocket {
  private readonly ws: WebSocket;
  private done = false;
  private readonly snaps = new SnapDecoder();
  private readonly statics = new LeanStatics();
  private readonly ground = newGround();
  /** Characters received and `snap`s, for the performance overlay. */
  received = 0;

  constructor(
    token: string,
    private readonly h: SocketHandlers,
  ) {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.ws = new WebSocket(`${proto}://${location.host}/ws?lean=1&token=${encodeURIComponent(token)}`);
    this.ws.addEventListener('open', () => {
      if (!this.done) this.h.onOpen();
    });
    this.ws.addEventListener('message', (ev) => this.onMessage(ev));
    this.ws.addEventListener('close', (ev) => {
      if (this.done) return;
      this.done = true;
      this.h.onClose(ev.code);
    });
  }

  get isOpen(): boolean {
    return !this.done && this.ws.readyState === WebSocket.OPEN;
  }

  send(msg: C2S): void {
    if (this.isOpen) this.ws.send(JSON.stringify(msg));
  }

  /** Closes without notifying onClose. */
  close(): void {
    if (this.done) return;
    this.done = true;
    try {
      this.ws.close(1000);
    } catch {
      // ignore
    }
  }

  private onMessage(ev: MessageEvent): void {
    if (this.done || typeof ev.data !== 'string') return;
    this.received += ev.data.length;
    let msg: S2C;
    try {
      msg = JSON.parse(ev.data) as S2C;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    try {
      if (msg.t === 'sd') msg = this.snaps.apply(msg);
      else if (msg.t === 'welcome') {
        this.ground.apply(msg.ground);
        msg = this.statics.fill(msg);
      } else if (msg.t === 'ground') {
        this.ground.apply(msg.chunks);
        return;
      } else if (msg.t === 'mapLayer') this.ground.apply(msg.ground);
      this.h.onMessage(msg);
    } catch (err) {
      console.error('[ws] error handling', msg.t, err);
    }
  }
}

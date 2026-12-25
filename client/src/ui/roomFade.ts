/**
 * Fade between the open world and a room (interiors 2026-12-23): dark while the map is swapped, with the building's name, then
 * open again. It lives on document.body, above the game, so the swap of the whole Game instance is never seen.
 *
 * roomFade.out() when E is pressed at a door (a soft pre-fade; opens again by itself when the server refuses), roomFade.cut(name)
 * when the new welcome arrives (or the server moved the player far), roomFade.in(ready) once the new map has drawn.
 */
import { el } from '../util/dom';

/** The server did not answer an enter / leave: show the game again. */
const GIVE_UP_MS = 900;
/** A slow computer still painting: show what there is. */
const SLOW_MS = 2500;

class RoomFade {
  private readonly name = el('div', { class: 'room-fade-name' });
  private readonly root = el('div', { class: 'room-fade' }, [this.name]);
  private timer = 0;
  private turn = 0;

  private mount(): void {
    if (!this.root.isConnected) document.body.append(this.root);
  }

  out(): void {
    this.mount();
    this.name.textContent = '';
    this.root.classList.remove('cut');
    void this.root.offsetWidth;
    this.root.classList.add('on');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.open(), GIVE_UP_MS);
  }

  /** Dark at once (no transition). */
  cut(name: string): void {
    this.mount();
    window.clearTimeout(this.timer);
    this.name.textContent = name;
    this.root.classList.add('cut', 'on');
    this.timer = window.setTimeout(() => this.open(), GIVE_UP_MS); // a hidden tab draws no frame
  }

  /** Opens when the new map is painted (`ready`, asked every frame from the second one on), after SLOW_MS in any case. */
  in(ready: () => boolean): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.open(), SLOW_MS);
    const turn = ++this.turn;
    const look = (): void => {
      if (turn !== this.turn) return;
      if (ready()) this.open();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(() => requestAnimationFrame(look));
  }

  private open(): void {
    this.turn++;
    window.clearTimeout(this.timer);
    this.root.classList.remove('cut');
    void this.root.offsetWidth;
    this.root.classList.remove('on');
  }
}

export const roomFade = new RoomFade();

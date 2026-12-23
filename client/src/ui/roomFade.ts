/**
 * Fade between the open world and a room (interiors 2026-12-23): dark while the map is swapped, with the building's name, then
 * open again. It lives on document.body, above the game, so the swap of the whole Game instance is never seen.
 *
 * roomFade.out() when E is pressed at a door (a soft pre-fade; opens again by itself when the server refuses), roomFade.cut(name)
 * when the new welcome arrives, roomFade.in() once the new map has drawn.
 */
import { el } from '../util/dom';

/** The server did not answer an enter / leave: show the game again. */
const GIVE_UP_MS = 900;

class RoomFade {
  private readonly name = el('div', { class: 'room-fade-name' });
  private readonly root = el('div', { class: 'room-fade' }, [this.name]);
  private timer = 0;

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

  /** The new map is on screen (two frames later: the first one may still be building its layers). */
  in(): void {
    requestAnimationFrame(() => requestAnimationFrame(() => this.open()));
  }

  private open(): void {
    window.clearTimeout(this.timer);
    this.root.classList.remove('cut');
    void this.root.offsetWidth;
    this.root.classList.remove('on');
  }
}

export const roomFade = new RoomFade();

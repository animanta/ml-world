// Drawings in 3D inside the Animanta editor: the Playground's three.js room,
// with the board of this very page on its big screen, since the editor may
// not use frames. It opens over the board and "Back to the board" hides it;
// the board keeps running underneath, so the screen shows it live.
import { startSpace } from "../space";

let showing = false;

let started = false;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  return made;
}

/** The board's hook for drawing just the part the room's screen shows; null gives the board its own view back. */
const board = window as unknown as { canvasIrCapture?: (wanted: null) => void };

function show(open: boolean): void {
  showing = open;
  if (!open) {
    board.canvasIrCapture?.(null);
  }
  document.body.classList.toggle("space-open", open);
  // The room's canvas takes its size from the page as it opens.
  window.dispatchEvent(new Event("resize"));
}

/** Opens the room over the board, starting it the first time. */
export function openSpace(): void {
  show(true);
  if (started) {
    return;
  }
  started = true;
  const canvas = element("canvas", "space-3d");
  canvas.setAttribute("aria-label", "A 3D room with the board on its screen");
  const event = element("p", "space-event");
  event.setAttribute("role", "status");
  const back = element("button", "space-back");
  back.type = "button";
  back.textContent = "Back to the board";
  back.addEventListener("click", () => {
    show(false);
  });
  document.body.append(canvas, event, back);
  startSpace({
    canvas,
    samePage: true,
    active: () => showing,
    onEvent: (text) => {
      event.textContent = text;
    },
  });
}

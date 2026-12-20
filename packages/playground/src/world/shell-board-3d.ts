// The board in 3D inside the Animanta editor: the Playground's View in 3D,
// with the board of this very page as the table, since the editor may not
// use frames. View in 3D tilts the live board down into the room, and Look
// from above hands the board back where the camera looks. The room (crates,
// balls, tablets) lives in the page and starts afresh each time it opens.
import { startBabylon } from "../babylon";
import type { BabylonRuntime } from "../babylon";

let running: Promise<BabylonRuntime> | undefined;

function made<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

/**
 * Starts the room on the first View in 3D, then leaves the switch to it:
 * `toggle` becomes the button that goes between 2D and 3D.
 */
export function viewBoardIn3d(toggle: HTMLButtonElement): void {
  const stage = document.getElementById("stage");
  if (running || !stage) {
    return;
  }
  const canvas = made("canvas", "board-3d");
  canvas.setAttribute("aria-label", "The board as the table of a 3D room");
  const fly = made("button", "board-3d-fly");
  fly.type = "button";
  fly.textContent = "Fly";
  fly.setAttribute("aria-pressed", "false");
  fly.hidden = true;
  const event = made("p", "board-3d-event");
  event.setAttribute("role", "status");
  event.hidden = true;
  document.body.append(canvas, fly, event);
  running = startBabylon({
    canvas,
    frame: { window, document, element: stage },
    toggle,
    fly,
    start: "2d",
    tilt: true,
    desk: true,
    preserveDrawingBuffer: true,
    onEvent: (text) => {
      event.textContent = text;
    },
    onMode: (mode) => {
      document.body.classList.toggle("board-in-3d", mode === "3d");
      fly.hidden = event.hidden = mode !== "3d";
    },
  });
  running.catch((error: unknown) => {
    canvas.remove();
    console.error("The board did not open in 3D", error);
  });
}

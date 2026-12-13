// Play and Stop in the Animanta editor: the room view runs its bodies under
// physics, and a click pushes a piece. Playing writes nothing to the World;
// Stop puts every piece back where the World has it. Walk goes through the
// room at eye height.
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { Physics } from "./room-shaping";
import { saveStart } from "./room-start";
import type { Start } from "./room-start";
import { RoomView } from "./room-view";

/** The choices for how a piece behaves when the room plays. */
export const PHYSICS: readonly (readonly [Physics, string])[] = [
  ["none", "Nothing"],
  ["moves", "Falls and can be pushed"],
  ["fixed", "Stays put"],
];

/** What Play and Stop act on and report to. */
export interface PlayControls {
  readonly world: WorldSnapshot;
  readonly selected: string;
  readonly button: HTMLButtonElement;
  readonly status: HTMLElement;
}

/** Why the physics engine did not start, in words a person can act on. */
function whyNot(error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  return /WebAssembly|Content Security/iu.test(reason)
    ? "this host does not let editors run WebAssembly, which the physics engine needs."
    : reason;
}

export async function togglePlay(view: unknown, controls: PlayControls): Promise<void> {
  const { world, selected, button, status } = controls;
  if (!(view instanceof RoomView)) {
    status.textContent = "Only a 3D room plays.";
    return;
  }
  if (view.playing) {
    view.stop(world, selected);
    button.textContent = "Play";
    status.textContent = "Stopped. Everything is back where the World has it.";
    return;
  }
  button.disabled = true;
  try {
    await view.play(world);
    button.textContent = "Stop";
    status.textContent = "Playing. Click a piece to push it. Nothing is saved while playing.";
  } catch (error) {
    status.textContent = `Cannot play here: ${whyNot(error)}`;
  } finally {
    button.disabled = false;
  }
}

/** What Walk acts on and reports to. */
export interface WalkControls {
  readonly world: WorldSnapshot;
  readonly button: HTMLButtonElement;
  readonly status: HTMLElement;
}

/** Starts or stops walking through the room at eye height. */
export function toggleWalk(view: unknown, controls: WalkControls): void {
  const { world, button, status } = controls;
  if (!(view instanceof RoomView)) {
    status.textContent = "Only a 3D room can be walked through.";
    return;
  }
  view.walk(world);
  button.textContent = view.walking ? "Stop walking" : "Walk";
  status.textContent = view.walking
    ? "Walking. Arrow keys or WASD move, drag to look around. Nothing is saved while walking."
    : "Back to the overview.";
}

/** What makes the walker's spot where people start, with what to tell the person; no write when it cannot be saved yet. */
export function startHere(
  view: unknown,
  world: WorldSnapshot,
): { readonly write?: Start["write"]; readonly message: string } {
  const eye = view instanceof RoomView ? view.eye : undefined;
  if (!eye) {
    return { message: "Walk to where people should start, then choose Start here." };
  }
  const start = saveStart(world, eye.position, eye.forward);
  return start
    ? { write: start.write, message: `People now start here, looking at ${start.target}.` }
    : { message: "Face a piece of the room, then choose Start here." };
}

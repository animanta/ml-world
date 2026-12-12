// Play and Stop in the Animanta editor: the room view runs its bodies under
// physics, and a click pushes a piece. Playing writes nothing to the World;
// Stop puts every piece back where the World has it.
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { Physics } from "./room-shaping";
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

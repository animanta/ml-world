// How `editor.js` hands the open World to the script it loads next
// (`board.js` or `room.js`). They are separate bundles, so the hand-off goes
// through a global slot rather than a shared module.
import type { OpeningChannel, WorldSdk } from "./shell-sdk";
import type { ServerEvent } from "ml-collab-codec";
import type { ShellWorldAuthoring } from "./shell-authoring";
import type { MountWorld } from "./shell-mounts";

export type Receive = (events: ServerEvent[]) => void;

export interface HandOff {
  readonly opening: OpeningChannel;
  readonly sdk: WorldSdk;
  readonly connection: unknown;
  readonly authoring: ShellWorldAuthoring;
  /** Sends what Shell delivers from now on to `receive`. */
  readonly deliverTo: (receive: Receive) => void;
  /** Shell's origin, for requests to it. */
  readonly parentOrigin: string;
  /** Opens another Animanta document live, when Shell offers it. */
  readonly mount?: MountWorld;
}

const SLOT = Symbol.for("canvas-ir.shell-world");

export function handOff(value: HandOff): void {
  (globalThis as Record<symbol, unknown>)[SLOT] = value;
}

export function received(): HandOff {
  const value = (globalThis as Record<symbol, unknown>)[SLOT];
  if (value === undefined) {
    throw new Error("No World was handed to this script");
  }
  return value as HandOff;
}

// The room around the board in 3D as the board keeps it: where each crate
// and ball rests and which windows stand lifted as tablets. The board saves
// it with itself (a root `room` parameter), so the room comes back as it was
// left when the board is opened again; anything unreadable is ignored and
// the room starts as new.
import type { TabletRecord } from "./room-scene";

export interface KeptThing {
  readonly kind: "crate" | "ball";
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
  readonly turn: { readonly x: number; readonly y: number; readonly z: number; readonly w: number };
}

export interface KeptRoom {
  readonly things: readonly KeptThing[];
  readonly tablets: readonly TabletRecord[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasNumbers(value: unknown, keys: readonly string[]): boolean {
  return isObject(value) && keys.every((key) => Number.isFinite(value[key]));
}

function isThing(value: unknown): value is KeptThing {
  return (
    isObject(value) &&
    (value.kind === "crate" || value.kind === "ball") &&
    hasNumbers(value.at, ["x", "y", "z"]) &&
    hasNumbers(value.turn, ["x", "y", "z", "w"])
  );
}

function isTablet(value: unknown): value is TabletRecord {
  return (
    isObject(value) &&
    typeof value.window === "string" &&
    hasNumbers(value.at, ["x", "y", "z"]) &&
    hasNumbers(value, ["yaw", "width", "height"])
  );
}

/** The kept room, or undefined when there is none or it does not read. */
export function readKeptRoom(value: unknown): KeptRoom | undefined {
  if (!isObject(value) || !Array.isArray(value.things) || !Array.isArray(value.tablets)) {
    return undefined;
  }
  const { things, tablets } = value as { things: unknown[]; tablets: unknown[] };
  return things.every(isThing) && tablets.every(isTablet) ? { things, tablets } : undefined;
}

/** To the millimeter, so a room that has come to rest saves as the same room. */
export function rounded(value: number): number {
  return Math.round(value * 1000) / 1000;
}

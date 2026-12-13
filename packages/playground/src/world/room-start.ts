// Where people start in a room World: the editor saves the walker's eye as
// the World's default camera, looking at the piece most nearly ahead. The
// room view opens from that camera, and a walk starts there.
import { moveCamera } from "@canvas-ir/world-document";
import type { WorldEntity, WorldPosition, WorldSnapshot } from "@canvas-ir/world-document";
import { ROOT_ID } from "ml-collab-codec";
import type { ChangeBuilder } from "ml-collab-codec";

/** The components of pieces a person can look at. */
const SEEN = new Set(["canvas-ir.mesh", "canvas-ir.surface"]);

/** How squarely a piece must be ahead to be what someone looks at: within about 45 degrees. */
const AHEAD = Math.SQRT1_2;

/** The ID a new start camera takes. */
const START_CAMERA = "start";

/** A saved start: what it writes, and the entity it looks at. */
export interface Start {
  readonly target: string;
  readonly write: (builder: ChangeBuilder) => void;
}

function rounded(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function difference(to: WorldPosition, from: WorldPosition): WorldPosition {
  return { x: to.x - from.x, y: to.y - from.y, z: (to.z ?? 0) - (from.z ?? 0) };
}

function dot(first: WorldPosition, second: WorldPosition): number {
  return first.x * second.x + first.y * second.y + (first.z ?? 0) * (second.z ?? 0);
}

function lengthOf(vector: WorldPosition): number {
  return Math.sqrt(dot(vector, vector));
}

/** How squarely `forward` from `eye` points at `at`: 1 straight ahead, 0 or less beside or behind. */
function facing(eye: WorldPosition, forward: WorldPosition, at: WorldPosition): number {
  const away = difference(at, eye);
  const product = lengthOf(away) * lengthOf(forward);
  return product === 0 ? 0 : dot(away, forward) / product;
}

function isPiece(world: WorldSnapshot, entity: WorldEntity): boolean {
  return SEEN.has(world.components.get(entity.componentId ?? "")?.name ?? "");
}

/** The piece most nearly in the direction `forward` from `eye`, or none when nothing is ahead. */
export function lookedAt(
  world: WorldSnapshot,
  eye: WorldPosition,
  forward: WorldPosition,
): string | undefined {
  let best: { id: string; facing: number } | undefined;
  for (const entity of world.entities.values()) {
    const score = isPiece(world, entity) ? facing(eye, forward, entity.worldPosition) : 0;
    if (score >= AHEAD && score > (best?.facing ?? 0)) {
      best = { id: entity.id, facing: score };
    }
  }
  return best?.id;
}

/** Saves `eye` as where people start, looking at what is ahead; undefined when nothing is ahead. */
export function saveStart(
  world: WorldSnapshot,
  eye: WorldPosition,
  forward: WorldPosition,
): Start | undefined {
  const target = lookedAt(world, eye, forward);
  if (target === undefined) {
    return undefined;
  }
  const position = { x: rounded(eye.x), y: rounded(eye.y), z: rounded(eye.z ?? 0) };
  const existing = world.cameras.get(world.defaultCameraId ?? "");
  return {
    target,
    write: (builder) => {
      if (existing) {
        moveCamera(builder, existing.id, position);
        builder.set(existing.id, "target", target);
        return;
      }
      const id = world.cameras.has(START_CAMERA) ? `${START_CAMERA}-view` : START_CAMERA;
      const children = builder.read(ROOT_ID)?.children.length ?? 0;
      builder.insertNode(ROOT_ID, children, { tag: "camera", id, props: { position, target } });
      builder.set(ROOT_ID, "defaultCamera", id);
    },
  };
}

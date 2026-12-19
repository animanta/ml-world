// What a new World becomes when a writer makes it a 3D room in Animanta: a
// small lit room (a floor, two walls, a table with a ball on it, a crate and
// a column) and a start view looking in, so there is something to walk through, play
// and reshape from the first moment. Every piece is an ordinary room piece
// the editor can move, recolor or remove.
import {
  openWorldSource,
  projectWorld,
  removeEntity,
  setEntityParameters,
  sizeEntity,
} from "@canvas-ir/world-document";
import type { WorldPosition, WorldSnapshot } from "@canvas-ir/world-document";
import type { ChangeBuilder, JsonObject } from "ml-collab-codec";
import { meshExtent } from "@canvas-ir/world-example/room";
import type { MeshShape } from "@canvas-ir/world-example/room";
import { addPiece, setPhysics } from "./room-shaping";
import type { Physics, Piece } from "./room-shaping";
import { saveStart } from "./room-start";
import { syncWorld } from "./world-sync";

interface Furnishing {
  readonly piece: Piece;
  readonly at: WorldPosition;
  /** Parameters that replace the piece's own, such as its size or color. */
  readonly look?: JsonObject;
  /** How it behaves when the room plays, when that differs from the piece's own. */
  readonly physics?: Physics;
}

const wall = { color: "#cbd5e1" };

const FURNISHINGS: readonly Furnishing[] = [
  {
    piece: "box",
    at: { x: 0, y: -0.05, z: 0 },
    look: { extent: { x: 8, y: 0.1, z: 8 }, color: "#475569" },
    // The view's own floor holds pieces up while playing.
    physics: "none",
  },
  {
    piece: "box",
    at: { x: 0, y: 1.25, z: 4 },
    look: { extent: { x: 8, y: 2.5, z: 0.1 }, ...wall },
    physics: "fixed",
  },
  {
    piece: "box",
    at: { x: -4, y: 1.25, z: 0 },
    look: { extent: { x: 0.1, y: 2.5, z: 8 }, ...wall },
    physics: "fixed",
  },
  {
    piece: "box",
    at: { x: 0, y: 0.375, z: 0.5 },
    look: { extent: { x: 1.6, y: 0.75, z: 0.9 }, color: "#a16207" },
    physics: "fixed",
  },
  { piece: "sphere", at: { x: 0.3, y: 1.05, z: 0.5 } },
  { piece: "box", at: { x: -2.2, y: 0.3, z: 2 } },
  { piece: "cylinder", at: { x: 2.2, y: 0.6, z: 2.2 } },
  { piece: "lamp", at: { x: 0, y: 2.4, z: 0.5 } },
  {
    piece: "lamp",
    at: { x: 0, y: 4, z: 0 },
    look: {
      type: "directional",
      color: "#ffffff",
      intensity: 0.7,
      direction: { x: -0.4, y: -1, z: 0.5 },
    },
  },
];

/** The World Animanta creates for a new document, the editor release's seed. */
export const NEW_WORLD =
  '<world id="new-world" version="5" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>';

/** The one entity a World Animanta creates holds. */
const PLACEHOLDER = "stage";

/** Where people first stand: inside the room, looking at the table. */
const EYE = { x: 2.6, y: 1.6, z: -3.2 };

function snapshot(builder: ChangeBuilder): WorldSnapshot {
  const projected = projectWorld(builder.current());
  if (!projected.ok) {
    throw new Error("The starter room is not a valid World");
  }
  return projected.value;
}

function furnish(builder: ChangeBuilder, { piece, at, look, physics }: Furnishing): void {
  const added = addPiece(snapshot(builder), piece, at);
  added.write(builder);
  if (look) {
    const parameters = { ...(snapshot(builder).entities.get(added.id)?.parameters ?? {}), ...look };
    setEntityParameters(builder, added.id, parameters);
    if (piece !== "lamp") {
      sizeEntity(builder, added.id, meshExtent(parameters as unknown as MeshShape));
    }
  }
  if (physics) {
    setPhysics(snapshot(builder), added.id, physics)(builder);
  }
}

/**
 * Turns a new World into the starter room, with its start view, replacing
 * whatever the board saved there first.
 */
export function furnishStarter(builder: ChangeBuilder): void {
  const created = openWorldSource(NEW_WORLD);
  if (!created.ok) {
    throw new Error("The new World seed is not a valid World");
  }
  syncWorld(builder, created.value);
  if (builder.read(PLACEHOLDER)) {
    removeEntity(builder, PLACEHOLDER);
  }
  for (const furnishing of FURNISHINGS) {
    furnish(builder, furnishing);
  }
  const table = snapshot(builder).entities.get("box-4");
  const forward = table
    ? { x: table.worldPosition.x - EYE.x, y: 0, z: (table.worldPosition.z ?? 0) - EYE.z }
    : { x: 0, y: 0, z: 1 };
  saveStart(snapshot(builder), EYE, forward)?.write(builder);
}

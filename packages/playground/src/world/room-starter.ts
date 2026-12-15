// What a new World holds when someone creates one in Animanta: a small lit
// room (a floor, two walls, a table with a ball on it, a crate and a column)
// and a start view looking in, so there is something to walk through, play
// and reshape from the first moment. Every piece is an ordinary room piece
// the editor can move, recolor or remove.
import { applyWorldChanges, projectWorld, setEntityParameters } from "@canvas-ir/world-document";
import type { WorldPosition, WorldSnapshot } from "@canvas-ir/world-document";
import { ChangeBuilder } from "ml-collab-codec";
import type { JsonObject, Table } from "ml-collab-codec";
import { addPiece, setPhysics } from "./room-shaping";
import type { Physics, Piece } from "./room-shaping";
import { saveStart } from "./room-start";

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

/** Where people first stand: inside the room, looking at the table. */
const EYE = { x: 2.6, y: 1.6, z: -3.2 };

function snapshot(table: Table): WorldSnapshot {
  const projected = projectWorld(table);
  if (!projected.ok) {
    throw new Error("The starter room is not a valid World");
  }
  return projected.value;
}

function step(table: Table, write: (builder: ChangeBuilder) => void): Table {
  const builder = new ChangeBuilder(table, { replica: "starter", seq: 1 });
  write(builder);
  return applyWorldChanges(table, builder.changes);
}

function furnish(table: Table, { piece, at, look, physics }: Furnishing): Table {
  const added = addPiece(snapshot(table), piece, at);
  let next = step(table, added.write);
  if (look) {
    const parameters = { ...(snapshot(next).entities.get(added.id)?.parameters ?? {}), ...look };
    next = step(next, (builder) => {
      setEntityParameters(builder, added.id, parameters);
    });
  }
  if (physics) {
    next = step(next, setPhysics(snapshot(next), added.id, physics));
  }
  return next;
}

/** Furnishes an empty 3D World as the starter room, with its start view. */
export function starterRoom(empty: Table): Table {
  const furnished = FURNISHINGS.reduce(furnish, empty);
  const table = snapshot(furnished).entities.get("box-4");
  const forward = table
    ? { x: table.worldPosition.x - EYE.x, y: 0, z: (table.worldPosition.z ?? 0) - EYE.z }
    : { x: 0, y: 0, z: 1 };
  const start = saveStart(snapshot(furnished), EYE, forward);
  return start ? step(furnished, start.write) : furnished;
}

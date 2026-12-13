import { expect, test } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { applyWorldChanges, openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { lookedAt, saveStart } from "../src/world/room-start";
import { addPiece } from "../src/world/room-shaping";

function opened(source: string): Table {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error("Expected a World");
  }
  return result.value;
}

function world(table: Table) {
  const projected = projectWorld(table);
  if (!projected.ok) {
    throw new Error("Expected a World");
  }
  return projected.value;
}

function apply(table: Table, write: (builder: ChangeBuilder) => void): Table {
  const builder = new ChangeBuilder(table, { replica: "t", seq: 1 });
  write(builder);
  return applyWorldChanges(table, builder.changes);
}

// A table that is not a piece, a box to the left and a ball ahead of the origin.
function room(): Table {
  let table = opened(
    '<world id="w" version="3" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" position.z="2" /></world>',
  );
  table = apply(table, addPiece(world(table), "box", { x: -3, y: 0.5, z: 0 }).write);
  return apply(table, addPiece(world(table), "sphere", { x: 0, y: 0.5, z: 4 }).write);
}

test("the piece most nearly ahead is the one looked at", () => {
  const snapshot = world(room());
  const eye = { x: 0, y: 1.6, z: 0 };
  expect(lookedAt(snapshot, eye, { x: 0, y: 0, z: 1 })).toBe("sphere-1");
  expect(lookedAt(snapshot, eye, { x: -1, y: 0, z: 0 })).toBe("box-1");
  expect(lookedAt(snapshot, eye, { x: 1, y: 0, z: -1 })).toBeUndefined();
  expect(lookedAt(snapshot, eye, { x: 1, y: 0, z: 1 })).toBeUndefined();
});

test("saving a start adds a default camera, and saving again moves it", () => {
  let table = room();
  const first = saveStart(world(table), { x: 0, y: 1.6, z: -2 }, { x: 0, y: 0, z: 1 });
  if (!first) {
    throw new Error("Expected a start");
  }
  table = apply(table, first.write);
  let saved = world(table);
  expect(saved.defaultCameraId).toBe("start");
  expect(saved.cameras.get("start")).toMatchObject({
    targetId: "sphere-1",
    position: { x: 0, y: 1.6, z: -2 },
  });
  const again = saveStart(saved, { x: 1, y: 1.6, z: 0 }, { x: -1, y: 0, z: 0 });
  if (!again) {
    throw new Error("Expected a start");
  }
  table = apply(table, again.write);
  saved = world(table);
  expect(saved.cameras.size).toBe(1);
  expect(saved.cameras.get("start")).toMatchObject({
    targetId: "box-1",
    position: { x: 1, y: 1.6, z: 0 },
  });
});

test("nothing ahead saves no start", () => {
  const snapshot = world(room());
  expect(saveStart(snapshot, { x: 0, y: 1.6, z: 10 }, { x: 0, y: 0, z: 1 })).toBeUndefined();
});

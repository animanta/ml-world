import { expect, test } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { applyWorldChanges, openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { roomOf } from "@canvas-ir/world-example/room";
import { bodiesOf } from "@canvas-ir/world-example/body";
import {
  addPiece,
  physicsOf,
  recolor,
  remove,
  setPhysics,
  turn,
  yawOf,
} from "../src/world/room-shaping";

function blank(): Table {
  const opened = openWorldSource(
    '<world id="w" version="3" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>',
  );
  if (!opened.ok) {
    throw new Error("Expected a World");
  }
  return opened.value;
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

test("pieces added to a plain World pin their components and make it a room", () => {
  let table = blank();
  const box = addPiece(world(table), "box", { x: 0, y: 0.5, z: 0 });
  table = apply(table, box.write);
  const lamp = addPiece(world(table), "lamp", { x: 0, y: 2.5, z: 0 });
  table = apply(table, lamp.write);
  const second = addPiece(world(table), "box", { x: 1, y: 0.5, z: 0 });
  table = apply(table, second.write);
  expect([box.id, lamp.id, second.id]).toEqual(["box-1", "lamp-1", "box-2"]);
  const room = roomOf(world(table));
  expect(room.meshes.map(({ entity }) => entity.id)).toEqual(["box-1", "box-2"]);
  expect(room.lights.map(({ entity }) => entity.id)).toEqual(["lamp-1"]);
  expect([...world(table).components.keys()]).toEqual(["pin:mesh", "pin:body", "pin:light"]);
});

test("a piece turns about the vertical, takes a color and goes away", () => {
  let table = blank();
  const box = addPiece(world(table), "box", { x: 0, y: 0.5, z: 0 });
  table = apply(table, box.write);
  table = apply(table, turn(box.id, 30));
  expect(yawOf(world(table).entities.get(box.id)?.rotation)).toBe(30);
  table = apply(table, turn(box.id, -135));
  expect(yawOf(world(table).entities.get(box.id)?.rotation)).toBe(-135);
  table = apply(table, recolor(world(table), box.id, "#ff0000"));
  expect(world(table).entities.get(box.id)?.parameters?.color).toBe("#ff0000");
  table = apply(table, remove(box.id));
  expect(world(table).entities.has(box.id)).toBe(false);
});

test("a box and a ball fall when the room plays, a column stays put, and a lamp has no body", () => {
  let table = blank();
  for (const piece of ["box", "sphere", "cylinder", "lamp"] as const) {
    table = apply(table, addPiece(world(table), piece, { x: 0, y: 1, z: 0 }).write);
  }
  const bodies = bodiesOf(world(table));
  expect(bodies.get("box-1")).toMatchObject({
    mass: 1,
    collider: { shape: "box", extent: { x: 0.6, y: 0.6, z: 0.6 } },
  });
  expect(bodies.get("sphere-1")?.collider).toEqual({ shape: "sphere", radius: 0.3 });
  expect(bodies.get("cylinder-1")).toMatchObject({ mass: 0, collider: { shape: "hull" } });
  expect(bodies.has("lamp-1")).toBe(false);
  expect(["box-1", "cylinder-1", "lamp-1"].map((id) => physicsOf(world(table), id))).toEqual([
    "moves",
    "fixed",
    "none",
  ]);
});

test("how a piece plays is saved, changed and taken away", () => {
  let table = blank();
  table = apply(table, addPiece(world(table), "box", { x: 0, y: 1, z: 0 }).write);
  table = apply(table, setPhysics(world(table), "box-1", "fixed"));
  expect(physicsOf(world(table), "box-1")).toBe("fixed");
  table = apply(table, setPhysics(world(table), "box-1", "none"));
  expect(physicsOf(world(table), "box-1")).toBe("none");
  expect(bodiesOf(world(table)).size).toBe(0);
  table = apply(table, setPhysics(world(table), "box-1", "moves"));
  expect(bodiesOf(world(table)).get("box-1")?.mass).toBe(1);
});

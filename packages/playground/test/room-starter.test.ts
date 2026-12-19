import { expect, test } from "bun:test";
import { applyWorldChanges, openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { ChangeBuilder } from "ml-collab-codec";
import { roomOf } from "@canvas-ir/world-example/room";
import { bodiesOf } from "@canvas-ir/world-example/body";
import { furnishStarter } from "../src/world/room-starter";
import { isUntouched } from "../src/world/shell-board";

// What Animanta creates for a new World.
const CREATED =
  '<world id="new-world" version="3" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>';

function project(table: Parameters<typeof projectWorld>[0]) {
  const projected = projectWorld(table);
  if (!projected.ok) {
    throw new Error("Expected a valid World");
  }
  return projected.value;
}

function starter() {
  const created = openWorldSource(CREATED);
  if (!created.ok) {
    throw new Error("Expected a World");
  }
  const builder = new ChangeBuilder(created.value, { replica: "t", seq: 1 });
  furnishStarter(builder);
  return project(applyWorldChanges(created.value, builder.changes));
}

test("a furnished World is no longer the one Animanta creates", () => {
  const created = openWorldSource(CREATED);
  if (!created.ok) {
    throw new Error("Expected a World");
  }
  expect(isUntouched(project(created.value))).toBe(true);
  expect(isUntouched(starter())).toBe(false);
});

test("a new World is a lit room with a floor, walls and pieces to play with", () => {
  const world = starter();
  const room = roomOf(world);
  expect(room.meshes).toHaveLength(7);
  expect(world.entities.has("stage")).toBe(false);
  expect(room.lights.map(({ value }) => value.type).sort()).toEqual(["directional", "point"]);
  const moving = [...bodiesOf(world).values()].filter(({ mass }) => mass > 0);
  expect(moving).toHaveLength(2);
});

test("a new World starts inside the room, looking at the table", () => {
  const world = starter();
  const start = world.cameras.get(world.defaultCameraId ?? "");
  expect(start?.position).toEqual({ x: 2.6, y: 1.6, z: -3.2 });
  expect(["box-4", "sphere-1"]).toContain(start?.targetId);
});

test("a World the board already saved into becomes the same starter room", () => {
  const saved = openWorldSource(
    '<world id="new-world" version="3" space="2d"><entity id="note-1" kind="note" position.x="40" position.y="20" /></world>',
  );
  if (!saved.ok) {
    throw new Error("Expected a World");
  }
  const builder = new ChangeBuilder(saved.value, { replica: "t", seq: 1 });
  furnishStarter(builder);
  const world = project(applyWorldChanges(saved.value, builder.changes));
  expect(world.space).toBe("3d");
  expect(world.entities.has("note-1")).toBe(false);
  expect(roomOf(world).meshes).toHaveLength(7);
});

test("the starter's final shapes and physical children store local half-sizes", () => {
  const world = starter();
  const size = (id: string) => world.entities.get(id)?.extent;
  expect(size("box-1")).toEqual({ x: 4, y: 0.05, z: 4 });
  expect(size("box-4")).toEqual({ x: 0.8, y: 0.375, z: 0.45 });
  expect(size("sphere-1")).toEqual({ x: 0.3, y: 0.3, z: 0.3 });
  expect(size("cylinder-1")).toEqual({ x: 0.2, y: 0.6, z: 0.2 });
  for (const id of bodiesOf(world).keys()) {
    const parent = size(id);
    if (!parent) {
      throw new Error("Expected a measured mesh");
    }
    expect(size(id + "/body")).toEqual(parent);
  }
});

import { expect, test } from "bun:test";
import { openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { roomOf } from "@canvas-ir/world-example/room";
import { bodiesOf } from "@canvas-ir/world-example/body";
import { starterRoom } from "../src/world/room-starter";

function starter() {
  const empty = openWorldSource('<world id="new-world" version="3" space="3d"></world>');
  if (!empty.ok) {
    throw new Error("Expected a World");
  }
  const projected = projectWorld(starterRoom(empty.value));
  if (!projected.ok) {
    throw new Error("Expected a valid starter room");
  }
  return projected.value;
}

test("a new World is a lit room with a floor, walls and pieces to play with", () => {
  const world = starter();
  const room = roomOf(world);
  expect(room.meshes).toHaveLength(7);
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

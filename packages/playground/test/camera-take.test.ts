import { test, expect } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import {
  applyWorldChanges,
  openWorldSource,
  worldToSource,
  projectWorld,
} from "@canvas-ir/world-document";
import { writeShot, shots, angleAt } from "../src/world/camera-take";

const start = { time: 0, eye: { x: 1, y: 2, z: -3 }, target: { x: 1, y: 1, z: 0 } };

const end = { time: 1000, eye: { x: 3, y: 1, z: -5 }, target: { x: -1, y: 1, z: 0 } };

function read(source: string) {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.diagnostics));
  }
  return result.value;
}

test("separate fixed and moving cameras survive a reopen and leave the entrance alone", () => {
  const table = read(
    '<world id="scene" version="5.1" space="3d"><entity id="box" kind="table" position.x="0" position.y="0"/><camera id="start" position.x="0" position.y="2" target="box"/></world>',
  );
  const builder = new ChangeBuilder(table, { replica: "film", seq: 1 });
  builder.set("$root", "defaultCamera", "start");
  writeShot(builder, "A", [start]);
  writeShot(builder, "B", [start, end]);
  const reopened = read(worldToSource(applyWorldChanges(table, builder.changes)));
  const projected = projectWorld(reopened);
  if (!projected.ok) {
    throw new Error("Bad camera references");
  }
  expect(projected.value.defaultCameraId).toBe("start");
  expect(shots(projected.value)).toEqual([
    { camera: "A", view: "A/view", track: [start] },
    { camera: "B", view: "B/view", track: [start, end] },
  ]);
});

test("seek samples virtual movement independently of previous frames", () => {
  expect(angleAt([start, end], 2000)).toEqual(end);
  expect(angleAt([start, end], 500)).toEqual({
    time: 500,
    eye: { x: 2, y: 1.5, z: -4 },
    target: { x: 0, y: 1, z: 0 },
  });
  expect(angleAt([start, end], 0)).toEqual(start);
  expect(angleAt([start], 500)).toEqual(start);
});

test("invalid camera samples never create a partial view", () => {
  const builder = new ChangeBuilder(read('<world id="room" version="5.1" space="3d"/>'), {
    replica: "film",
    seq: 1,
  });
  for (const track of [[], [end], [start, start], [start, { ...end, eye: end.target }]]) {
    expect(() => {
      writeShot(builder, "invalid", track);
    }).toThrow();
  }
  expect(builder.changes).toHaveLength(0);
});

import { expect, test } from "bun:test";
import { readKeptRoom } from "../src/room-keep";
import type { KeptRoom } from "../src/room-keep";
import { openBoardLayout } from "../src/world/board-layout";
import { saveBoardLayout } from "../src/world/board-source";
import { emptyLayout } from "../src/world/board-state";

const room: KeptRoom = {
  things: [
    { kind: "crate", at: { x: 1, y: 0.35, z: -2 }, turn: { x: 0, y: 0.383, z: 0, w: 0.924 } },
    { kind: "ball", at: { x: -0.5, y: 0.3, z: 1.25 }, turn: { x: 0, y: 0, z: 0, w: 1 } },
  ],
  tablets: [{ window: "physics", at: { x: 0, y: 1.2, z: 1 }, yaw: 0.5, width: 1.2, height: 0.8 }],
};

test("the room around the board in 3D is saved with the board and comes back the same", () => {
  const saved = saveBoardLayout({ ...emptyLayout(), room });
  const reopened = openBoardLayout(saved);
  expect(readKeptRoom(reopened.room)).toEqual(room);
  expect(saveBoardLayout(reopened)).toBe(saved);
});

test("a room that does not read starts the room as new", () => {
  expect(readKeptRoom(undefined)).toBeUndefined();
  expect(readKeptRoom({ things: [{ kind: "piano" }], tablets: [] })).toBeUndefined();
  expect(readKeptRoom({ things: [], tablets: [{ window: "x" }] })).toBeUndefined();
});

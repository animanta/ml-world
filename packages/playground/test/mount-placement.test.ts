import { test, expect } from "bun:test";
import { deskExtent, placePanel } from "../src/world/mount-placement";

const desk = { position: { x: 20, y: 15 }, extent: { x: 60, y: 30 }, rotation: { angle: 0 } };

test("desk sizes use host units and omit depth", () => {
  expect(deskExtent({ x: 1.2, y: 0.6, z: 0.2 }, 400)).toEqual({ x: 480, y: 240 });
});

test("a new view clears turned panels and chooses the closest available side", () => {
  const turned = { ...desk, rotation: { angle: Math.PI / 2 } };
  const position = placePanel(desk, [turned]);
  expect(position).toEqual({ x: 134, y: 15 });
  expect(placePanel(desk, [{ ...desk, position }, turned])).toEqual({ x: -94, y: 15 });
  expect(placePanel(desk, [{ ...turned, position: { x: 20, y: 155 } }])).toBe(desk.position);
});

test("in a room, place along the facing panel's right axis and ignore distant mounts", () => {
  const room = {
    position: { x: 3, y: 1, z: 2 },
    rotation: { x: 0, y: 1, z: 0, w: 1 },
    extent: { x: 1, y: 0.5, z: 0.1 },
  };
  const next = placePanel(room, [room]);
  expect(next.x).toBeCloseTo(3);
  expect(next.z).toBeCloseTo(-0.1);
  expect(placePanel(room, [{ ...room, position: { x: 5, y: 1, z: 2 } }])).toBe(room.position);
});

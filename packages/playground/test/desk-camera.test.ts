import { expect, test } from "bun:test";
import { deskDistance } from "../src/desk-camera";

const window = { id: "table", title: "Table", x: 4900, y: -1180, width: 874, height: 556, bar: 44 };

const camera = { radius: 3.55, aspect: 16 / 9, fov: 0.9, units: 300 };

const center = { x: 5337, y: -902 };

test("the focused tablet fits above the desk on landscape and portrait screens", () => {
  const distance = deskDistance([window], center, camera);
  expect(distance * Math.tan(camera.fov / 2) * camera.units).toBeGreaterThan(window.height);
  expect(deskDistance([window], center, { ...camera, aspect: 9 / 16 })).toBeGreaterThan(distance);
});

test("empty space and a distant overview retain their camera distance", () => {
  expect(deskDistance([window], { x: 0, y: 0 }, camera)).toBe(camera.radius);
  expect(deskDistance([window], center, { ...camera, radius: 9 })).toBe(9);
});

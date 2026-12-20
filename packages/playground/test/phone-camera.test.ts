import { expect, test } from "bun:test";
import { PhoneMove, moveFormat } from "../src/ar/camera-move";
import type { Pose } from "../src/ar/geometry";
import { phoneTrack } from "../src/world/phone-camera";
import { angleAt } from "../src/world/camera-take";

const first: Pose = { r: [1, 0, 0, 0, -1, 0, 0, 0, -1], t: [0.2, 0.3, 1] };

const opening = { time: 0, eye: { x: 2, y: 2, z: -3 }, target: { x: 2, y: 2, z: 1 } };

test("the first optical frame is the origin and a rightward phone move follows the starting camera", () => {
  const recording = new PhoneMove();
  recording.add(first, 25000);
  recording.add({ ...first, t: [0, 0.3, 1] }, 25010);
  recording.add({ ...first, t: [-0.3, 0.3, 1] }, 25100);
  const data: unknown = JSON.parse(recording.export());
  expect(data).toEqual({
    format: moveFormat,
    samples: [
      { time: 0, offset: [0, 0, 0], forward: [0, 0, 1] },
      { time: 100, offset: [0.5, 0, 0], forward: [0, 0, 1] },
    ],
  });
  const track = phoneTrack(data, opening, 1000);
  expect(track[0]).toEqual(opening);
  expect(angleAt(track, 1000).eye).toEqual({ x: 2.5, y: 2, z: -3 });
  const reverse = { ...opening, target: { x: 2, y: 2, z: -5 } };
  const clipped = phoneTrack(data, reverse, 50);
  expect(clipped.at(-1)).toEqual({
    time: 50,
    eye: { x: 1.75, y: 2, z: -3 },
    target: { x: 1.75, y: 2, z: -5 },
  });
});

test("turning the handheld camera pans the virtual view without moving its eye", () => {
  const recording = new PhoneMove();
  recording.add({ ...first, t: [0, 0, 0] }, 0);
  const sine = 0.5;
  const cosine = Math.sqrt(0.75);
  recording.add({ r: [cosine, 0, sine, 0, -1, 0, sine, 0, -cosine], t: [0, 0, 0] }, 100);
  const last = angleAt(phoneTrack(JSON.parse(recording.export()), opening, 1000), 100);
  expect(last.eye).toEqual(opening.eye);
  expect(last.target.x).toBeCloseTo(4);
  expect(last.target.z).toBeCloseTo(-3 + 4 * cosine);
});

test("lost tracking and malformed files never bridge a missing camera path", () => {
  const recording = new PhoneMove();
  recording.add(first, 0);
  expect(recording.add(first, 600)).toBe("lost");
  expect(() => recording.export()).toThrow();
  const start = { time: 0, forward: [0, 0, 1], offset: [0, 0, 0] };
  for (const next of [
    { time: 600 },
    { time: 0 },
    { time: 50, forward: [0, 0, -1] },
    { time: 50, offset: [0, 0, NaN] },
    { time: 100, forward: [0, 0, 4] },
  ]) {
    expect(() =>
      phoneTrack({ format: moveFormat, samples: [start, { ...start, ...next }] }, opening, 2000),
    ).toThrow();
  }
  expect(() => phoneTrack({ events: [] }, opening, 2000)).toThrow("AR table");
});

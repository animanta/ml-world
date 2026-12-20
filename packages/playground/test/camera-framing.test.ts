import type { Vec3 } from "@canvas-ir/motion";
import type { CameraPose } from "../src/world/camera-take";
import { test, expect } from "bun:test";
import { cross, dot, normalize, sub, v } from "@canvas-ir/motion";
import { angleAt } from "../src/world/camera-take";
import { frameShot } from "../src/world/camera-framing";

const direction = { subject: "Both", azimuth: 0, elevation: 0, sweep: 0 } as const;

const lens = { aspect: 1.5, fov: 0.8, near: 1, duration: 5000 };

const bounds = [v(-2, 0, -1), v(4, 2, 1)];

test("static direction uses the whole cast and leaves more distance for portrait", () => {
  const still = frameShot(bounds, direction, lens);
  expect(still).toHaveLength(1);
  const wide = angleAt(still, 0);
  expect(wide.target).toEqual(v(1, 1, 0));
  expect(wide.eye.x).toBe(1);
  expect(wide.eye.y).toBe(1);
  const tall = angleAt(frameShot(bounds, direction, { ...lens, aspect: 0.5 }), 0);
  expect(tall.eye.z).toBeGreaterThan(wide.eye.z);
});

function checkPose(pose: CameraPose, corners: Vec3[], aspect: number) {
  const { eye, target } = pose;
  const forward = normalize(sub(target, eye));
  const side = normalize(cross(forward, v(0, 1, 0)));
  const vertical = cross(side, forward);
  for (const corner of corners) {
    const point = sub(corner, eye);
    const depth = dot(point, forward);
    const half = depth * Math.tan(lens.fov / 2);
    expect(depth).toBeGreaterThan(lens.near);
    expect(Math.abs(dot(point, vertical))).toBeLessThan(half);
    expect(Math.abs(dot(point, side))).toBeLessThan(half * aspect);
  }
}

test("the full cast fits inside interpolated orbit frames in both orientations", () => {
  const corners = [];
  for (const x of [-2, 4]) {
    for (const y of [0, 2]) {
      corners.push(v(x, y, -1), v(x, y, 1));
    }
  }
  for (const aspect of [0.56, 1.78]) {
    const track = frameShot(
      bounds,
      { ...direction, azimuth: 45, elevation: 28, sweep: -360 },
      { ...lens, aspect },
    );
    expect(track.at(-1)?.time).toBe(lens.duration);
    for (let time = 0; time <= lens.duration; time += 25) {
      checkPose(angleAt(track, time), corners, aspect);
    }
  }
});

test("missing performers, impossible framing and invalid inputs cannot produce a track", () => {
  expect(() => frameShot([], direction, lens)).toThrow("Load");
  expect(() => frameShot(bounds, direction, { ...lens, duration: 0 })).toThrow("Load");
  expect(() => frameShot(bounds, direction, { ...lens, aspect: 0.001 })).toThrow("closer");
  expect(() => frameShot(bounds, { ...direction, sweep: Infinity }, lens)).toThrow("angles");
});

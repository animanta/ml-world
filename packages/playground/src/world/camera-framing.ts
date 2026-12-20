// Plan against the whole recording, including the fingers and moving root.
// Keep just two extrema per performer. No scene, GPU or current playhead required.
import { add, cross, dot, scale, sub, v } from "@canvas-ir/motion";
import type { Body, Vec3 } from "@canvas-ir/motion";
import type { CameraPose } from "./camera-take";
import type { Role } from "./room-performers";

export interface Direction {
  subject: Role | "Both";
  azimuth: number;
  elevation: number;
  sweep: number;
}

interface Lens {
  fov: number;
  aspect: number;
  near: number;
  duration: number;
}

function* points(body: Body) {
  for (const joint of Object.values(body.joints)) {
    yield joint.p;
  }
  for (const hand of [body.hands.left, body.hands.right]) {
    if (hand) {
      yield* hand.points;
    }
  }
}

export function motionBounds(bodies: readonly Body[], origin: Vec3) {
  let low = v(Infinity, Infinity, Infinity);
  let high = scale(low, -1);
  for (const body of bodies) {
    if (!body.root) {
      continue;
    }
    const offset = sub(body.root, origin);
    for (const point of points(body)) {
      const { x, y, z } = add(offset, point);
      low = v(Math.min(low.x, x), Math.min(low.y, y), Math.min(low.z, z));
      high = v(Math.max(high.x, x), Math.max(high.y, y), Math.max(high.z, z));
    }
  }
  // The largest mannequin joint has a 10 cm radius.
  const padding = v(0.1, 0.1, 0.1);
  return [sub(low, padding), add(high, padding)];
}

function corners(bounds: Vec3[]) {
  const axis = (key: keyof Vec3) => {
    const values = bounds.map((point) => point[key]);
    return [Math.min(...values), Math.max(...values)];
  };
  const box: Vec3[] = [];
  const depths = axis("z");
  for (const x of axis("x")) {
    for (const y of axis("y")) {
      box.push(...depths.map((z) => v(x, y, z)));
    }
  }
  return box;
}

function axes(yaw: number, tilt: number) {
  const back = v(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
  const side = v(Math.cos(yaw), 0, -Math.sin(yaw));
  return { back, side, vertical: cross(back, side) };
}

// Each corner needs enough depth for both slopes of the perspective frustum.
// Leave 6% on each edge and keep the radius constant throughout an orbit.
function distance(offsets: Vec3[], basis: ReturnType<typeof axes>, lens: Lens) {
  const height = Math.tan(lens.fov / 2) * 0.88;
  const width = height * lens.aspect;
  const { back, side, vertical } = basis;
  return Math.max(
    ...offsets.map(
      (point) =>
        dot(back, point) +
        Math.max(
          lens.near + 0.1,
          Math.abs(dot(side, point)) / width,
          Math.abs(dot(vertical, point)) / height,
        ),
    ),
  );
}

function cameraPath(direction: Direction, duration: number) {
  const { azimuth, elevation, sweep } = direction;
  if (!(Math.abs(azimuth) <= 180 && elevation >= 0 && elevation <= 80 && Math.abs(sweep) <= 360)) {
    throw new Error("Check camera angles.");
  }
  const radians = Math.PI / 180;
  const steps = Math.ceil(Math.abs(sweep) / 2);
  const path = [];
  for (let index = 0; index <= steps; index++) {
    const ratio = steps ? index / steps : 0;
    path.push({
      time: ratio * duration,
      basis: axes((azimuth + ratio * sweep) * radians, elevation * radians),
    });
  }
  return path;
}

export function frameShot(bounds: Vec3[], direction: Direction, lens: Lens): CameraPose[] {
  if (!bounds.length || !(lens.duration > 0) || !(lens.aspect > 0)) {
    throw new Error("Load the selected performers first.");
  }
  const box = corners(bounds);
  const target = scale(box.reduce(add), 1 / box.length);
  const offsets = box.map((point) => sub(point, target));
  const path = cameraPath(direction, lens.duration);
  const radius = Math.max(1, ...path.map(({ basis }) => distance(offsets, basis, lens)));
  if (!Number.isFinite(radius) || radius > 60) {
    throw new Error("Move the performers closer or widen the window.");
  }
  return path.map(({ time, basis }) => ({
    time,
    target,
    eye: add(target, scale(basis.back, radius)),
  }));
}

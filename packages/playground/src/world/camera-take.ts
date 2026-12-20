// A film camera and its independent view. The target holds the virtual camera
// track, in room metres and milliseconds on the performance clock.
import { insertEntity } from "@canvas-ir/world-document";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { ChangeBuilder, JsonValue } from "ml-collab-codec";

interface Point {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  time: number;
  eye: Point;
  target: Point;
}

export interface Shot {
  camera: string;
  view: string;
  track: CameraPose[];
}

const kind = "camera-target";

function point(value: unknown): value is Point {
  if (!value || typeof value !== "object") {
    return false;
  }
  const { x, y, z } = value as Point;
  return [x, y, z].every(Number.isFinite);
}

function pose(value: unknown): value is CameraPose {
  if (!value || typeof value !== "object") {
    return false;
  }
  const { time, eye, target } = value as CameraPose;
  return (
    Number.isFinite(time) &&
    point(eye) &&
    point(target) &&
    Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z) > 0.001
  );
}

function trackOf(value: unknown) {
  if (!Array.isArray(value) || !value.every(pose) || value[0]?.time !== 0) {
    return undefined;
  }
  return value.every((frame, index) => frame.time > (value[index - 1]?.time ?? -1))
    ? value
    : undefined;
}

export function shots(world: WorldSnapshot): Shot[] {
  const result: Shot[] = [];
  for (const view of world.views.values()) {
    const camera = world.cameras.get(view.cameraId);
    if (!camera) {
      continue;
    }
    const target = world.entities.get(camera.targetId);
    if (target?.kind !== kind) {
      continue;
    }
    const track = trackOf(target.parameters?.track);
    if (track) {
      result.push({ camera: camera.id, view: view.id, track });
    }
  }
  return result;
}

export function writeShot(builder: ChangeBuilder, camera: string, track: CameraPose[]) {
  const first = track[0];
  if (!first || !trackOf(track)) {
    throw new Error("Expected ordered virtual camera samples from time zero");
  }
  const target = camera + "/aim";
  insertEntity(builder, {
    id: target,
    kind,
    position: first.target,
    parameters: { track: track as unknown as JsonValue },
  });
  const index = builder.read("$root")?.children.length ?? 0;
  builder.insertNode("$root", index, {
    tag: "camera",
    id: camera,
    props: { position: { ...first.eye }, target },
  });
  builder.insertNode("$root", index + 1, { tag: "view", id: camera + "/view", props: { camera } });
}

function blend(from: Point, to: Point, ratio: number): Point {
  return {
    x: from.x + (to.x - from.x) * ratio,
    y: from.y + (to.y - from.y) * ratio,
    z: from.z + (to.z - from.z) * ratio,
  };
}

function upperBound(track: readonly CameraPose[], time: number) {
  let low = 0;
  let high = track.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((track[mid]?.time ?? Infinity) <= time) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

/** Random-access playback holds the final angle beyond the camera take. */
export function angleAt(track: readonly CameraPose[], time: number): CameraPose {
  const low = upperBound(track, time);
  const from = track[Math.max(0, low - 1)];
  const to = track[low];
  if (!from) {
    throw new Error("Empty camera take");
  }
  if (!to || time <= from.time) {
    return from;
  }
  const ratio = (time - from.time) / (to.time - from.time);
  const eye = blend(from.eye, to.eye, ratio);
  const target = blend(from.target, to.target, ratio);
  const sample = { time, eye, target };
  return pose(sample) ? sample : from;
}

import { add, scale, sub, distance, length, normalize, cross, v, dot } from "@canvas-ir/motion";
import type { Vec3 } from "@canvas-ir/motion";
import { moveFormat, maxDuration, maxGap } from "../ar/camera-move";
import type { PhoneSample } from "../ar/camera-move";
import type { V3 } from "../ar/geometry";
import type { CameraPose } from "./camera-take";
import { angleAt } from "./camera-take";

function vector(value: unknown): value is V3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((part: unknown) => typeof part === "number" && Number.isFinite(part))
  );
}

function sample(value: unknown): value is PhoneSample {
  if (
    !(value instanceof Object) ||
    !("time" in value) ||
    !("offset" in value) ||
    !("forward" in value)
  ) {
    return false;
  }
  return Number.isFinite(value.time) && vector(value.offset) && vector(value.forward);
}

function read(data: unknown): PhoneSample[] {
  if (
    !(data instanceof Object) ||
    !("format" in data) ||
    data.format !== moveFormat ||
    !("samples" in data)
  ) {
    throw new Error("Choose a World camera move from the AR table.");
  }
  return readSamples(data.samples);
}

function readSamples(rows: unknown): PhoneSample[] {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 1201 || !rows.every(sample)) {
    throw new Error("Invalid phone camera samples.");
  }
  return rows;
}

function continuous(current: PhoneSample, previous: PhoneSample | undefined) {
  if (!previous) {
    return (
      current.time === 0 && Math.hypot(...current.offset) < 0.001 && current.forward[2] > 0.999
    );
  }
  const elapsed = current.time - previous.time;
  return (
    elapsed > 0 &&
    elapsed <= maxGap &&
    current.time <= maxDuration &&
    dot(v(...current.forward), v(...previous.forward)) > 0
  );
}

// Phone axes are right, down and forward. The World camera is upright
// and keeps the virtual lens and distance to its initial aim point.
function basis(start: CameraPose) {
  const forward = normalize(sub(start.target, start.eye));
  const right = cross(v(0, 1, 0), forward);
  if (length(right) < 0.01) {
    throw new Error("Choose a less vertical opening angle.");
  }
  const side = normalize(right);
  const down = cross(side, forward);
  return ([x, y, z]: V3): Vec3 => add(add(scale(side, x), scale(down, y)), scale(forward, z));
}

export function phoneTrack(data: unknown, start: CameraPose, duration: number) {
  const samples = read(data);
  const map = basis(start);
  const focus = distance(start.eye, start.target);
  const track: CameraPose[] = [];
  for (const [index, row] of samples.entries()) {
    if (
      !continuous(row, samples[index - 1]) ||
      Math.abs(Math.hypot(...row.forward) - 1) > 0.001 ||
      Math.hypot(...row.offset) > 100
    ) {
      throw new Error("Discontinuous phone move. Record again with the markers in view.");
    }
    const aim = normalize(map(row.forward));
    if (Math.abs(aim.y) > 0.999) {
      throw new Error("The phone points too close to vertical.");
    }
    const eye = add(start.eye, map(row.offset));
    track.push({ time: row.time, eye, target: add(eye, scale(aim, focus)) });
  }
  const end = angleAt(track, duration);
  if (end.time === duration) {
    return [...track.filter((point) => point.time < duration), end];
  }
  return track;
}

export async function readPhoneFile(file: File): Promise<unknown> {
  if (file.size > 512 * 1024) {
    throw new Error("Choose a camera move under 512 KiB.");
  }
  try {
    const data: unknown = JSON.parse(await file.text());
    return data;
  } catch {
    throw new Error("Invalid camera file.");
  }
}

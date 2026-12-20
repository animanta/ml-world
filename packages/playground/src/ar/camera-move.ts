// Express each camera in the first camera's optical frame. This keeps the
// marker map, absolute table pose and sensor timestamps out of the export.
import { rotate, toCamera, toTable, transpose } from "./geometry";
import type { Pose, V3 } from "./geometry";

export interface PhoneSample {
  time: number;
  offset: V3;
  forward: V3;
}

export const moveFormat = "world-camera-move-v1";

export const maxGap = 500;

export const maxDuration = 60000;

function relativeSample(first: Pose, current: Pose, time: number): PhoneSample {
  const center = toTable(current, [0, 0, 0]);
  const axis = rotate(transpose(current.r), [0, 0, 1]);
  return { time, offset: toCamera(first, center), forward: rotate(first.r, axis) };
}

export class PhoneMove {
  private first?: { pose: Pose; time: number };

  readonly samples: PhoneSample[] = [];

  add(pose: Pose, time: number) {
    this.first ??= { pose, time };
    const elapsed = time - this.first.time;
    const last = this.samples.at(-1);
    if (last && elapsed - last.time > maxGap) {
      return "lost";
    }
    if (elapsed > maxDuration) {
      return "full";
    }
    if (!last || elapsed - last.time >= 50) {
      this.samples.push(relativeSample(this.first.pose, pose, elapsed));
    }
    return "recording";
  }

  export() {
    if (this.samples.length < 2) {
      throw new Error("Too few camera samples");
    }
    return JSON.stringify({ format: moveFormat, samples: this.samples });
  }
}

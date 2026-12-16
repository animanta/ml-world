// Time for hosts that play mounted elements. `Playback` is a host's clock in
// present mode: play, pause, seek and rate, read as an `ElementTime`. A render
// host does not play at all: it asks for one picture per frame at that frame's
// time, so the frames come out the same on every run.
import type { IRDocument } from "canvas-ir";
import { mountPicture } from "./mount-drawing";
import type { ElementTime, ItemPlacement, MountedElement } from "./mounts";

/** A host's playback clock, read from `now` (seconds) and never written to any document. */
export class Playback {
  /** Where playback stood when it last started, sought or changed rate. */
  private from = 0;

  /** `now` at that moment. */
  private since = 0;

  private playing = false;

  private rate = 1;

  constructor(private readonly now: () => number = () => performance.now() / 1000) {}

  private seconds(): number {
    return this.playing ? this.from + (this.now() - this.since) * this.rate : this.from;
  }

  /** Where playback stands, for `MountHost.time`. */
  time(): ElementTime {
    return { seconds: this.seconds(), rate: this.rate, playing: this.playing };
  }

  play(): void {
    if (!this.playing) {
      this.since = this.now();
      this.playing = true;
    }
  }

  pause(): void {
    this.from = this.seconds();
    this.playing = false;
  }

  seek(seconds: number): void {
    this.from = seconds;
    this.since = this.now();
  }

  setRate(rate: number): void {
    this.from = this.seconds();
    this.since = this.now();
    this.rate = rate;
  }
}

/** Which frames a render host draws: `count` frames at `fps`, the first at `start` seconds. */
export interface FrameRange {
  readonly fps: number;
  readonly count: number;
  readonly start?: number;
}

/**
 * A render host's frames of one mount: frame n is the mount's picture at
 * `start + n / fps` seconds, playing at rate 1. Empty for an element that
 * does not draw.
 */
export function renderFrames(
  element: MountedElement,
  placements: ReadonlyMap<string, ItemPlacement>,
  { fps, count, start = 0 }: FrameRange,
): IRDocument[] {
  const frames: IRDocument[] = [];
  for (let frame = 0; frame < count; frame += 1) {
    const picture = mountPicture(element, placements, {
      seconds: start + frame / fps,
      rate: 1,
      playing: true,
    });
    if (!picture) {
      return [];
    }
    frames.push(picture);
  }
  return frames;
}

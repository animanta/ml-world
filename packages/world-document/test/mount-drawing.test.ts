import { expect, test } from "bun:test";
import { RecordingContext } from "canvas-ir";
import type { IRDocument } from "canvas-ir";
import { itemView, mountPicture, Playback, renderFrames, STILL, turnOf } from "../src/index";
import type { ElementNode, ElementTime, ItemPlacement, MountedElement } from "../src/index";

/** A square drawn around its own origin. */
function square(half: number): IRDocument {
  const context = new RecordingContext();
  context.fillStyle = "#336699";
  context.fillRect(-half, -half, half * 2, half * 2);
  return context.getDocument();
}

// A time-based element: a ball rolls across its space at one unit a second; the space is a strip under it.
function rolling(draws = true): MountedElement {
  const ball: ElementNode = {
    id: "ball",
    position: { x: 0, y: 0 },
    extent: { x: 0.1, y: 0.1 },
    move: "free",
  };
  return {
    space: () => ({ x: 2, y: 0.5 }),
    nodes: () => [ball],
    edit: () => ({ ok: false, reason: "nothing to edit" }),
    ...(draws
      ? {
          draw: (time: ElementTime) => {
            const strip = new RecordingContext();
            strip.fillStyle = "#eeeeee";
            strip.fillRect(-2 + time.seconds, -0.5, 0.2, 1);
            return { space: strip.getDocument(), nodes: new Map([["ball", square(0.1)]]) };
          },
        }
      : {}),
    dispose: () => undefined,
  };
}

/** The mount's picture at a time, which a drawing element always has. */
function pictureAt(element: MountedElement, seconds: number): IRDocument {
  const picture = mountPicture(element, new Map(), { seconds, rate: 1, playing: true });
  if (!picture) {
    throw new Error("Expected a picture");
  }
  return picture;
}

const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function transforms(picture: IRDocument | undefined): number[][] {
  return (picture?.ops ?? []).map((op) => {
    const matrix = "transform" in op ? op.transform : IDENTITY;
    return Object.values(matrix).map((value: number) => Math.round(value * 1000) / 1000);
  });
}

test("an element that does not draw has no picture", () => {
  expect(mountPicture(rolling(false))).toBeUndefined();
});

test("the same time draws the same picture, and another time a different one", () => {
  const element = rolling();
  expect(pictureAt(element, 1.5)).toEqual(pictureAt(element, 1.5));
  expect(pictureAt(element, 1.5)).not.toEqual(pictureAt(element, 0.5));
  expect(mountPicture(element)).toEqual(pictureAt(element, 0));
});

test("an item drawn on its own goes where the World placed it, turned with it, y down", () => {
  const placements = new Map<string, ItemPlacement>([
    [
      "ball",
      {
        entityId: "m~ball",
        item: "ball",
        position: { x: 1, y: 0.25 },
        rotation: { angle: Math.PI / 2 },
      },
    ],
  ]);
  const ops = transforms(mountPicture(rolling(), placements));
  expect(ops).toHaveLength(2);
  expect(ops[1]).toEqual([0, -1, 1, 0, 1, -0.25]);
});

test("a quaternion turn about z reads as the same angle", () => {
  const half = Math.PI / 4;
  expect(turnOf({ x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) })).toBeCloseTo(Math.PI / 2);
  expect(itemView({ position: { x: 0, y: 0 } })).toEqual({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
});

test("playback runs from where it was sought, at its rate, and holds while paused", () => {
  let now = 100;
  const playback = new Playback(() => now);
  expect(playback.time()).toEqual(STILL);
  playback.play();
  now += 2;
  expect(playback.time()).toEqual({ seconds: 2, rate: 1, playing: true });
  playback.setRate(2);
  now += 1;
  expect(playback.time().seconds).toBe(4);
  playback.pause();
  now += 5;
  expect(playback.time()).toEqual({ seconds: 4, rate: 2, playing: false });
  playback.seek(10);
  playback.play();
  now += 0.5;
  expect(playback.time().seconds).toBe(11);
});

test("a render host's frames are the pictures at each frame's time, the same on every run", () => {
  const element = rolling();
  const frames = renderFrames(element, new Map(), { fps: 4, count: 3, start: 1 });
  expect(frames).toHaveLength(3);
  expect(frames[2]).toEqual(pictureAt(element, 1.5));
  expect(renderFrames(element, new Map(), { fps: 4, count: 3, start: 1 })).toEqual(frames);
  expect(renderFrames(rolling(false), new Map(), { fps: 4, count: 3 })).toEqual([]);
});

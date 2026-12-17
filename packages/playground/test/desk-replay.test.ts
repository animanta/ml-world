import { expect, test } from "bun:test";
import { deskFrames, deskView } from "../src/world/desk-replay";

test("AR frame replay preserves tracking gaps and recovers on the other work area", () => {
  const frame = (x: number) => ({
    kind: "frame",
    data: {
      trackingState: "tracked",
      rawFit: { pose: { r: [1, 0, 0, 0, 0, 1, 0, -1, 0], t: [-x, 0, 0.36] } },
    },
  });
  const [left, gap, right] = deskFrames({
    events: [
      frame(-0.176),
      { kind: "frame", data: { trackingState: "lost" } },
      { kind: "calibration" },
      frame(0.176),
    ],
  });
  expect(gap).toBeUndefined();
  if (!left || !right) {
    throw new Error("Missing tracked pose");
  }
  const first = deskView(left, 390, 800);
  const second = deskView(right, 390, 800);
  if (!first || !second) {
    throw new Error("Missing view");
  }
  expect(first.a * 160 + first.e).toBeCloseTo(195);
  expect(second.a * 512 + second.e).toBeCloseTo(195);
  expect(first.a).toBeCloseTo(second.a);
  expect(deskView({ ...left, t: [0, 0, -1] }, 390, 800)).toBeUndefined();
});

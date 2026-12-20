import { motionBounds } from "./camera-framing";
import { unpackRecording } from "../motion/material-take";
import { duration, frameIndexAt, loadTake, solveTake, sub } from "@canvas-ir/motion";
import { digestOf } from "@canvas-ir/world-document";
import { materialDigest } from "./room-performers";
import type { Material } from "./shell-sdk";

export async function decodeRecording(file: Material, bytes: Uint8Array) {
  if (file.size !== bytes.length || (await digestOf(bytes)) !== materialDigest(file)) {
    throw new Error("Recording does not match the saved version");
  }
  const take = loadTake(unpackRecording(bytes));
  const length = duration(take);
  if (
    !(length > 0 && Number.isFinite(length)) ||
    take.frames.some(
      (frame, index) => !Number.isFinite(frame.t) || frame.t < (take.frames[index - 1]?.t ?? 0),
    )
  ) {
    throw new Error("Choose a Motion Lab recording with a valid timeline");
  }
  const bodies = solveTake(take);
  const origin = bodies.find((body) => body.seen && body.root)?.root;
  if (!origin) {
    throw new Error("No performer found in this recording");
  }
  return {
    length,
    bounds: () => motionBounds(bodies, origin),
    sample(time: number) {
      const body = bodies[frameIndexAt(take, time)];
      return body?.root ? { body, offset: sub(body.root, origin) } : undefined;
    },
  };
}

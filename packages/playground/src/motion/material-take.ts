import { zipSync, unzipSync } from "fflate";
import { saveTake } from "@canvas-ir/motion";
import type { Take } from "@canvas-ir/motion";

const maximum = 16 * 1024 * 1024;

const entry = "motion-take.json";

/** Only the lead's body and hand observations from the main camera go to the room. */
export function materialTake({ version, name, setup, camera, created, frames }: Take) {
  const lead = frames.map(({ t, pose, hands }) => ({ t, ...(pose && { pose }), hands }));
  const text = saveTake({ version, name, setup, camera, created, frames: lead });
  const data = new TextEncoder().encode(text);
  if (data.length > maximum) {
    throw new Error("This recording exceeds 16 MiB. Export a shorter take.");
  }
  return zipSync({ [entry]: data });
}

export function unpackRecording(bytes: Uint8Array): string {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return new TextDecoder().decode(bytes);
  }
  let found = false;
  const archive = unzipSync(bytes, {
    filter(file) {
      if (found || file.name !== entry || file.originalSize > maximum) {
        throw new Error("Expected a single Motion Lab take up to 16 MiB");
      }
      found = true;
      return true;
    },
  });
  const data = archive[entry];
  if (!data) {
    throw new Error("No Motion Lab take in this archive");
  }
  return new TextDecoder().decode(data);
}

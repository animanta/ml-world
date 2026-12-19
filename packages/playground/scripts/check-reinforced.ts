import source from "@canvas-ir/world-example/reinforced.world" with { type: "text" };
import type { FrameLocator } from "playwright-core";

export async function openReinforced(frame: FrameLocator, wall = "#corridor"): Promise<void> {
  await frame.getByLabel(/^Open \.world/u).setInputFiles({
    name: "reinforced.world",
    mimeType: "text/plain",
    buffer: Buffer.from(source),
  });
  await reinforcedWall(frame, wall).waitFor();
}

export function reinforcedWall(frame: FrameLocator, wall = "#corridor") {
  return frame.locator(
    `${wall}[data-wall="clay-screen"][data-threshold="10"][data-state="intact"]`,
  );
}

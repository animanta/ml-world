import type { ImageRef, Rect } from "./types";

export function wholeSource(source: Rect, image: ImageRef) {
  return (
    source.x === 0 &&
    source.y === 0 &&
    source.width === image.width &&
    source.height === image.height
  );
}

// Keep the old normalized encoding wherever it already identifies the call.
export function imageMode(count: number, source: Rect, image: ImageRef) {
  if (count === 2) {
    return { drawMode: "natural" as const };
  }
  return count === 8 && wholeSource(source, image) ? { drawMode: "crop" as const } : {};
}

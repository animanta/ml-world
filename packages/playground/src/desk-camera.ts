import type { Point } from "canvas-ir";
import type { FloorWindow } from "./floor";

/** The camera aims at the desk, so a standing window needs the upper half of the view. */
export function deskDistance(
  windows: readonly FloorWindow[],
  point: Point,
  camera: { radius: number; aspect: number; fov: number; units: number },
) {
  const focus = [...windows]
    .reverse()
    .find(
      (w) =>
        point.x >= w.x && point.x <= w.x + w.width && point.y >= w.y && point.y <= w.y + w.height,
    );
  if (!focus) {
    return camera.radius;
  }
  const halfWidth = focus.width / 2 + Math.abs(point.x - focus.x - focus.width / 2);
  const height = focus.height + Math.abs(point.y - focus.y - focus.height / 2);
  const span = Math.max(height, halfWidth / camera.aspect);
  // Leave room for the tilt toward the viewer and the controls at the edges.
  return Math.max(camera.radius, (1.3 * span) / (camera.units * Math.tan(camera.fov / 2)));
}

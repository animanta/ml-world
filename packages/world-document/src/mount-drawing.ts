// A mounted element drawn as one Canvas IR picture: its space, then each item
// it draws on its own, at the frame the host shows it in (its own, or where
// the World placed it). 2D hosts composite this picture, and a render host
// records one per frame.
import { RecordingContext, replayDocument } from "canvas-ir";
import type { IRDocument, Matrix2D } from "canvas-ir";
import type { WorldRotation } from "./model";
import { placedNodes, STILL } from "./mounts";
import type { ElementFrame, ElementTime, ItemPlacement, MountedElement } from "./mounts";

/** How far a frame turns about the mount's z axis, counterclockwise with y up, in radians. */
export function turnOf(rotation?: WorldRotation): number {
  if (!rotation) {
    return 0;
  }
  return "angle" in rotation ? rotation.angle : 2 * Math.atan2(rotation.z, rotation.w);
}

/**
 * Where an item's own drawing goes in its space's drawing: at the item, turned
 * with it. Drawings point y down, so the turn runs the other way.
 */
export function itemView(frame: ElementFrame): Matrix2D {
  const turn = 0 - turnOf(frame.rotation);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return { a: cos, b: sin, c: 0 - sin, d: cos, e: frame.position.x, f: 0 - frame.position.y };
}

/**
 * The whole mount at `time` as one drawing, in its space's units with the
 * origin at the space's centre and y down; undefined for an element that does
 * not draw. Items it does not draw on its own are left to the host.
 */
export function mountPicture(
  element: MountedElement,
  placements: ReadonlyMap<string, ItemPlacement> = new Map(),
  time: ElementTime = STILL,
): IRDocument | undefined {
  if (!element.draw) {
    return undefined;
  }
  const picture = element.draw(time);
  const context = new RecordingContext();
  if (picture.space) {
    replayDocument(context, picture.space);
  }
  for (const node of placedNodes(element.nodes(), placements)) {
    const drawing = picture.nodes?.get(node.id);
    if (drawing) {
      replayDocument(context, drawing, { view: itemView(node) });
    }
  }
  return context.getDocument();
}

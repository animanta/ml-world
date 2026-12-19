import { transformOp } from "canvas-ir";
import type { IRDocument, Point, Rect } from "canvas-ir";
import type { WorldEntity } from "@canvas-ir/world-document";
import { boardPoint, componentId, placementKinds } from "./board-state";
import type { Layout } from "./board-state";
import { connectorOf } from "./board-links";
import { drawingId } from "./drawing-root";

/** Canvas items are laid out from their corner. World stores the centre of a measured item. */
export interface BoardFrame {
  readonly extent?: Point;
  readonly fallback?: string;
  readonly drawingCenter?: Point;
}

type Bounds = (key: string) => Rect | null;

const keys = { icons: "icon", windows: "window", content: "content" };

export function measureBoard(layout: Layout, bounds: Bounds, widget: Bounds) {
  function measure(id: string, box: Rect | null, drawing = false) {
    if (!box) {
      return;
    }
    const extent = { x: box.width / 2, y: box.height / 2 };
    const frames = (layout.frames ??= {});
    const drawingCenter = { x: box.x + extent.x, y: box.y + extent.y };
    frames[id] = {
      ...frames[id],
      extent,
      ...(drawing ? { drawingCenter, fallback: frames[id]?.fallback ?? id + "/ir" } : {}),
    };
  }
  for (const category of placementKinds) {
    for (const name of Object.keys(layout[category])) {
      const id = componentId(category, name);
      const box = bounds(keys[category] + ":" + name);
      measure(id, measuredBox(layout, id, box));
    }
  }
  for (const id of Object.keys(layout.widgets)) {
    measure(id, widget(id));
  }
  for (const id of [...Object.keys(layout.samples), ...Object.keys(layout.works)]) {
    measure(id, bounds("board:" + id));
  }
  for (const drawing of layout.drawings ?? []) {
    const name = drawingId(drawing);
    const kind = connectorOf(drawing) ? "link" : "drawing";
    measure(componentId(kind, name), bounds("board:" + name), true);
  }
}

export function placeEntry(layout: Layout, id: string, corner: Point) {
  const { extent, fallback, drawingCenter } = layout.frames?.[id] ?? {};
  const position =
    drawingCenter ?? (extent ? { x: corner.x + extent.x, y: corner.y + extent.y } : corner);
  return {
    position: boardPoint(position, layout.axis),
    ...(extent ? { extent } : {}),
    ...(fallback ? { fallback } : {}),
  };
}

/** Legacy entries without dimensions still use the original board coordinates. */
export function restoreFrame(layout: Layout, entity: WorldEntity) {
  const { id, extent, fallbackId } = entity;
  const position = boardPoint(entity.position, layout.axis);
  if (!extent && !fallbackId) {
    return position;
  }
  const drawing = ["drawing", "link"].includes(entity.kind);
  const frames = (layout.frames ??= {});
  frames[id] = {
    ...(extent ? { extent } : {}),
    ...(fallbackId ? { fallback: fallbackId } : {}),
    ...(drawing ? { drawingCenter: position } : {}),
  };
  return cornerOf(position, drawing ? undefined : extent);
}

function cornerOf(position: Point, extent?: Point) {
  return extent ? { x: position.x - extent.x, y: position.y - extent.y } : position;
}

export function localDrawing(drawing: IRDocument, layout: Layout, id: string) {
  const center = layout.frames?.[id]?.drawingCenter;
  if (!center) {
    return drawing;
  }
  const offset = { a: 1, b: 0, c: 0, d: 1, e: -center.x, f: -center.y };
  return { ...drawing, ops: drawing.ops.map((op) => transformOp(op, offset)) };
}

// A closed window is a saved opening point until its first measurement.
function measuredBox(layout: Layout, id: string, box: Rect | null) {
  if (box) {
    return box;
  }
  if (!id.startsWith("windows:") || layout.frames?.[id]?.extent) {
    return null;
  }
  return { x: 0, y: 0, width: 0, height: 0 };
}

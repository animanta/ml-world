import { matchesPin } from "@canvas-ir/world-document";
import type { WorldEntity, WorldSnapshot } from "@canvas-ir/world-document";
import { RecordingContext, replayDocument } from "canvas-ir";
import type { Op } from "canvas-ir";

const drawing = { name: "canvas-ir.board.drawing", declaration: "1.0.0", implementation: "1.0.0" };

/** A native fallback may remain visible when its authoring package cannot be read. */
export function movable(world: WorldSnapshot, entity: WorldEntity) {
  if (entity.parentId !== undefined) {
    return false;
  }
  if (entity.kind !== "drawing" || world.profile !== "canvas-ir.board@2") {
    return true;
  }
  const pin = world.components.get(entity.componentId ?? "");
  return !!pin && matchesPin(pin, drawing);
}

// The picture can be composed directly onto another desk. Never let a child
// clear the host, sample its backdrop or resolve images through its registry.
function portable(op: Op) {
  if (op.kind !== "stroke" && op.kind !== "fill" && op.kind !== "text") {
    return false;
  }
  const paint = op.kind === "stroke" ? op.stroke.paint : op.paint;
  return (
    typeof paint === "string" &&
    op.compositing.globalCompositeOperation === "source-over" &&
    op.compositing.filter === "none"
  );
}

function canReplay(ops: readonly Op[]) {
  return ops.length > 0 && ops.every(portable);
}

export function mountedDrawing(world: WorldSnapshot, id: string, scale: number) {
  const entity = world.entities.get(id);
  const extent = entity?.extent;
  if (!extent || !entity.fallbackId || entity.fallbackId !== entity.drawingId) {
    return undefined;
  }
  const source = world.drawings.get(entity.fallbackId);
  if (source?.entityId !== id) {
    return undefined;
  }
  const { ops } = source.document;
  if (!canReplay(ops)) {
    return undefined;
  }
  const context = new RecordingContext();
  const x = extent.x * scale;
  const y = extent.y * scale;
  context.beginPath();
  context.rect(-x, -y, x * 2, y * 2);
  context.clip();
  // Local drawing coordinates always point down. The host places the origin
  // and applies the panel rotation. Group IDs and tool metadata stay local.
  replayDocument(
    context,
    { version: 1, ops },
    { view: { a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 } },
  );
  return context.getDocument();
}

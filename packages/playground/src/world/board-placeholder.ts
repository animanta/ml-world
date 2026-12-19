import { multiply, replayDocument } from "canvas-ir";
import type { IRDocument, Matrix2D } from "canvas-ir";
import { turnOf } from "@canvas-ir/world-document";
import type { WorldEntity } from "@canvas-ir/world-document";
import { boardPoint } from "./board-state";
import type { Layout } from "./board-state";

export interface BoardPlaceholder {
  readonly entity: WorldEntity;
  readonly drawing?: IRDocument;
}

/** Fallbacks are paint only. The original nodes stay in the document, outside the editable scene. */
export function drawPlaceholders(ctx: CanvasRenderingContext2D, device: Matrix2D, layout: Layout) {
  for (const { entity, drawing } of layout.preserved?.placeholders ?? []) {
    const { x, y } = boardPoint(entity.worldPosition, layout.axis);
    const angle = turnOf(entity.worldRotation) * (layout.axis === "up" ? -1 : 1);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const view = multiply(device, { a: cosine, b: sine, c: -sine, d: cosine, e: x, f: y });
    if (drawing) {
      replayDocument(ctx, drawing, { view });
    } else if (entity.extent) {
      ctx.save();
      ctx.setTransform(view);
      const { x: w, y: h } = entity.extent;
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-w, -h, 2 * w, 2 * h);
      ctx.strokeStyle = "#64748b";
      ctx.strokeRect(-w, -h, 2 * w, 2 * h);
      ctx.fillStyle = "#334155";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "14px system-ui";
      ctx.fillText(entity.kind + " · read-only", 0, 0, w * 1.9);
      ctx.restore();
    }
  }
}

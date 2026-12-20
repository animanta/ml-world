import type { CreationTool, ToolContext } from "@canvas-ir/toolkit";
import type { Point, RecordingContext } from "canvas-ir";

type Stamp = Pick<CreationTool, "name" | "text" | "key"> & {
  readonly owner: string;
  readonly connectable: boolean;
  next(value?: number): number;
  draw(ctx: RecordingContext, value: number): void;
};

function drawingAt(key: string | null) {
  return key?.startsWith("board:") ? key.slice(6) : undefined;
}

function existing({ host }: ToolContext, at: Point, stamp: Stamp) {
  const id = drawingAt(host.keyAt(at));
  if (!id) {
    return undefined;
  }
  const scene = host.scene();
  const meta = scene.getGroup(id)?.meta;
  if (meta?.owner !== stamp.owner || meta.piece !== stamp.name) {
    return undefined;
  }
  const box = scene.bounds(id, "geometry");
  if (!box || typeof meta.value !== "number") {
    return undefined;
  }
  return { id, value: meta.value, center: { x: box.x + box.width / 2, y: box.y + box.height / 2 } };
}

/** A second press with the same tool updates a saved piece at its current location. */
export function stampTool(stamp: Stamp): CreationTool {
  const { name, text, key, owner, connectable } = stamp;
  return {
    name,
    text,
    key,
    begin(context, screen) {
      const { host, nextId, place } = context;
      let at = screen;
      return {
        move(point) {
          at = point;
        },
        finish() {
          const prior = existing(context, at, stamp);
          const center = prior?.center ?? place(at);
          const value = stamp.next(prior?.value);
          host.commit(
            prior?.id ?? nextId(),
            (ctx) => {
              ctx.translate(center.x, center.y);
              stamp.draw(ctx, value);
            },
            { owner, piece: name, value, connectable },
          );
        },
      };
    },
  };
}

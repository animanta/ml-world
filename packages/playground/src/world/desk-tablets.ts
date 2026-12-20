import { multiply, applyToPoint } from "canvas-ir";
import type { Matrix2D, Point } from "canvas-ir";
import type { FloorWindow } from "../floor";
import { turnOf } from "@canvas-ir/world-document";
import type { WorldEntity } from "@canvas-ir/world-document";

interface Placement {
  entity: WorldEntity;
  units: number;
  size: Point;
}

/** Board coordinates point down, mounted item positions point up. */
export function localPoint({ entity, units }: Placement, point: Point) {
  const angle = turnOf(entity.worldRotation);
  const x = (point.x - entity.worldPosition.x) / units;
  const y = (point.y - entity.worldPosition.y) / units;
  return {
    x: x * Math.cos(angle) + y * Math.sin(angle),
    y: x * Math.sin(angle) - y * Math.cos(angle),
  };
}

type MountedWindow = FloorWindow & { panel: NonNullable<FloorWindow["panel"]> };

const windows = new WeakMap<object, MountedWindow[]>();

export function mountedWindows(board: object) {
  return windows.get(board) ?? [];
}

interface View<T> {
  paint(ctx: CanvasRenderingContext2D, device: Matrix2D, entry: T): void;
  move(entity: WorldEntity, point: Point): void;
}

export function showTablets<T extends Placement>(board: object, entries: T[], view: View<T>) {
  windows.set(
    board,
    entries.map((entry) => tablet(entry, view)),
  );
}

// The standing face is upright even if the panel lies at an angle on the desk.
// The grip above the content belongs to the tablet, never to the document.
function frame({ entity, size, units }: Placement) {
  const { x, y } = entity.worldPosition;
  const angle = turnOf(entity.worldRotation);
  const width = 2 * size.x * units;
  const body = 2 * size.y * units;
  const bar = Math.min(width / 12, body / 6);
  const height = body + bar;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const center = y + bar / 2;
  const upright = {
    a: cosine,
    b: -sine,
    c: sine,
    d: cosine,
    e: x - cosine * x - sine * y,
    f: center + sine * x - cosine * y,
  };
  return { x, y, width, height, bar, upright, center, cosine, sine };
}

function tablet<T extends Placement>(entry: T, view: View<T>): MountedWindow {
  const { entity } = entry;
  const { x, y, width, height, bar, upright, center, cosine, sine } = frame(entry);
  return {
    id: "mount:" + entity.id,
    title: "Mounted document",
    x: x - width / 2,
    y: y - height / 2,
    width,
    height,
    bar,
    panel: {
      paint(ctx, device) {
        view.paint(ctx, multiply(device, upright), entry);
      },
      toBoard(point) {
        const dx = point.x - x;
        const dy = point.y - center;
        return { x: x + cosine * dx - sine * dy, y: y + sine * dx + cosine * dy };
      },
      onBar(point) {
        return applyToPoint(upright, point.x, point.y).y <= y - height / 2 + bar;
      },
      move(dx, dy) {
        if (!entity.parentId && !entity.relativeTo) {
          view.move(entity, { x: entity.position.x + dx, y: entity.position.y + dy });
        }
      },
    },
  };
}

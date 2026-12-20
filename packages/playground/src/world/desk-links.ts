import { fromMeta } from "@canvas-ir/toolkit";
import type { Board, End } from "@canvas-ir/toolkit";
import { turnOf } from "@canvas-ir/world-document";
import type { ElementNode, WorldEntity, WorldSnapshot } from "@canvas-ir/world-document";
import { replayDocument } from "canvas-ir";
import type { Point, Rect, Matrix2D, Group, IRDocument } from "canvas-ir";

interface Panel {
  entity: Pick<WorldEntity, "id" | "worldRotation" | "worldPosition">;
  target: string;
  units: number;
  nodes: readonly ElementNode[];
}

export type LinkBoard = Pick<Board, "hooks" | "scene" | "documentOf"> & {
  router: Pick<Board["router"], "toWorld">;
  connectors: Pick<Board["connectors"], "ids">;
};

const prefix = "mount:";

// Keep a removed panel's connectors loose when the same document is added again.
export function panelHasLinks(world: WorldSnapshot, id: string) {
  const start = prefix + "[" + JSON.stringify(id) + ",";
  return [...world.entities.values()].some((entity) => {
    if (entity.kind !== "link") {
      return false;
    }
    return [entity.parameters?.from, entity.parameters?.to].some(
      (end) =>
        !!end &&
        typeof end === "object" &&
        "key" in end &&
        typeof end.key === "string" &&
        end.key.startsWith(start),
    );
  });
}

// The same source may occur more than once. A replacement source must not inherit its links.
export function cardKey(panel: Panel, node: ElementNode) {
  return mountedKey(panel.entity.id, panel.target, node.id);
}

export function mountedKey(panel: string, target: string, item: string) {
  return prefix + JSON.stringify([panel, target, item]);
}

function bounds({ entity, units }: Panel, node: ElementNode): Rect {
  const turn = turnOf(entity.worldRotation);
  const { x, y } = node.position;
  const centerX = entity.worldPosition.x + units * (x * Math.cos(turn) + y * Math.sin(turn));
  const centerY = entity.worldPosition.y + units * (x * Math.sin(turn) - y * Math.cos(turn));
  const angle = turn - turnOf(node.rotation);
  const cos = Math.abs(Math.cos(angle)) * units;
  const sin = Math.abs(Math.sin(angle)) * units;
  const w = node.extent.x * cos + node.extent.y * sin;
  const h = node.extent.y * cos + node.extent.x * sin;
  return { x: centerX - w, y: centerY - h, width: w * 2, height: h * 2 };
}

function mounted(end?: End) {
  return typeof end?.key === "string" && end.key.startsWith(prefix);
}

function loose(ctx: CanvasRenderingContext2D, device: Matrix2D, end: Point) {
  ctx.save();
  ctx.setTransform(device);
  const unit = 1 / Math.hypot(device.a, device.b);
  ctx.beginPath();
  ctx.arc(end.x, end.y, 6 * unit, 0, 2 * Math.PI);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.strokeStyle = "#b45309";
  ctx.lineWidth = 2 * unit;
  ctx.stroke();
  ctx.restore();
}

export class DeskLinks {
  private readonly boxes = new Map<string, Rect>();

  private readonly drawings = new WeakMap<Group, IRDocument>();

  constructor(
    private readonly board: LinkBoard,
    pick: (point: Point) => string | null | undefined,
  ) {
    const { hooks } = board;
    const keyAt = hooks.keyAt?.bind(hooks);
    const boxOf = hooks.boxOf?.bind(hooks);
    hooks.keyAt = (screen) => {
      const key = pick(board.router.toWorld(screen));
      return key === undefined ? keyAt?.(screen) : key;
    };
    hooks.boxOf = (key) => (key.startsWith(prefix) ? (this.boxes.get(key) ?? null) : boxOf?.(key));
  }

  update(panels: readonly Panel[]) {
    this.boxes.clear();
    for (const panel of panels) {
      for (const node of panel.nodes) {
        this.boxes.set(cardKey(panel, node), bounds(panel, node));
      }
    }
  }

  // The board draws below opaque panel backgrounds. Replay just the affected arrows on top.
  paint(ctx: CanvasRenderingContext2D, device: Matrix2D) {
    for (const id of this.board.connectors.ids()) {
      const group = this.board.scene.getGroup(id);
      const link = fromMeta(group?.meta);
      if (!group || !link || (!mounted(link.from) && !mounted(link.to))) {
        continue;
      }
      const drawing = this.drawings.get(group) ?? this.board.documentOf(id);
      this.drawings.set(group, drawing);
      replayDocument(ctx, drawing, { view: device });
      this.mark(ctx, device, link.from);
      this.mark(ctx, device, link.to);
    }
  }

  private mark(ctx: CanvasRenderingContext2D, device: Matrix2D, end?: End) {
    if (end?.key && mounted(end) && !this.boxes.has(end.key)) {
      loose(ctx, device, end);
    }
  }
}

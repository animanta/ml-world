import { SampleView } from "./sample-view";
import { beside } from "./desk-anchors";
import type { ViewRequest } from "./desk-anchors";
import { DeskLinks, cardKey } from "./desk-links";
import type { LinkBoard } from "./desk-links";
import { providerFor } from "./shell-formats";
import { deskScale } from "./desk-transform";
import { mountPicture, placedNodes, turnOf } from "@canvas-ir/world-document";
import type { ElementNode, ElementAnchor, WorldEntity } from "@canvas-ir/world-document";
import type { Board } from "@canvas-ir/toolkit";
import { multiply, replayDocument } from "canvas-ir";
import type { Matrix2D, Point, Rect } from "canvas-ir";
import type { MountDrop, ShownMount } from "./mount-layer";

type Panel = ReturnType<typeof panel>;

function dimensions({ mount, element }: ShownMount) {
  const provider = element && providerFor(mount.ref, mount.element);
  return {
    nativeUnits: provider?.deskUnitsPerMeter ?? 1,
    units: provider ? provider.deskUnitsPerMeter * deskScale(mount.entity) : 1,
    size: element?.space() ?? mount.entity.extent ?? { x: 110, y: 32 },
  };
}

function panel(shown: ShownMount) {
  const { mount, element, problem } = shown;
  const anchors = element?.anchors?.() ?? [];
  const surface = element instanceof SampleView ? element : undefined;
  return {
    anchors,
    element,
    ...dimensions(shown),
    entity: mount.entity,
    target: mount.ref.target,
    surface,
    picture: element && !surface ? mountPicture(element, mount.placements) : undefined,
    nodes: element ? [...placedNodes(element.nodes(), mount.placements), ...anchors] : [],
    available: !!element,
    problem,
  };
}

/** Board coordinates point down, mounted item positions point up. */
function localPoint({ entity, units }: Panel, point: Point) {
  const angle = turnOf(entity.worldRotation);
  const x = (point.x - entity.worldPosition.x) / units;
  const y = (point.y - entity.worldPosition.y) / units;
  return {
    x: x * Math.cos(angle) + y * Math.sin(angle),
    y: x * Math.sin(angle) - y * Math.cos(angle),
  };
}

function hit(node: ElementNode, point: Point) {
  const x = point.x - node.position.x;
  const y = point.y - node.position.y;
  const turn = turnOf(node.rotation);
  return (
    Math.abs(x * Math.cos(turn) + y * Math.sin(turn)) <= node.extent.x &&
    Math.abs(y * Math.cos(turn) - x * Math.sin(turn)) <= node.extent.y
  );
}

function draw(ctx: CanvasRenderingContext2D, device: Matrix2D, entry: Panel) {
  const { entity, size, picture, available } = entry;
  const { x, y } = entity.worldPosition;
  const angle = turnOf(entity.worldRotation);
  const cosine = Math.cos(angle) * entry.units;
  const sine = Math.sin(angle) * entry.units;
  const view = multiply(device, { a: cosine, b: sine, c: -sine, d: cosine, e: x, f: y });
  ctx.save();
  ctx.setTransform(view);
  ctx.fillStyle = available ? "#f1f5f9" : "#e2e8f0";
  ctx.fillRect(-size.x, -size.y, 2 * size.x, 2 * size.y);
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1 / entry.units;
  ctx.strokeRect(-size.x, -size.y, 2 * size.x, 2 * size.y);
  if (!available) {
    ctx.fillStyle = "#334155";
    ctx.font = "14px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(entry.problem ?? "Document unavailable", 0, 5, size.x * 1.9);
  }
  ctx.restore();
  if (entry.surface) {
    entry.surface.paint(ctx, view);
  } else if (picture) {
    replayDocument(ctx, picture, { view });
  }
  return view;
}

function outline(ctx: CanvasRenderingContext2D, view: Matrix2D, size: Point) {
  ctx.save();
  ctx.setTransform(view);
  const gap = 3 / Math.hypot(view.a, view.b);
  ctx.strokeStyle = "#0284c7";
  ctx.lineWidth = gap;
  ctx.strokeRect(-size.x - gap, -size.y - gap, 2 * (size.x + gap), 2 * (size.y + gap));
  ctx.restore();
}

interface Actions {
  addView?(request: ViewRequest): void;
  reveal?(box: Rect): void;
  selected(): string | undefined;
  choose(id: string): void;
  drop(event: MountDrop): void;
  move(entity: WorldEntity, position: Point): void;
}

export class DeskLayer {
  editable = false;

  private readonly links: DeskLinks;

  private entries: Panel[] = [];

  private preview: Point | undefined;

  constructor(
    private readonly board: LinkBoard & Pick<Board, "render">,
    private readonly actions: Actions,
  ) {
    this.links = new DeskLinks(board, (point) => this.key(point));
    const overlay = board.hooks.overlay?.bind(board.hooks);
    const grab = board.hooks.grab?.bind(board.hooks);
    board.hooks.overlay = (ctx, device, scale) => {
      overlay?.(ctx, device, scale);
      this.paint(ctx, device);
    };
    const wheel = board.hooks.overlayWheel?.bind(board.hooks);
    board.hooks.overlayWheel = (point, input) => {
      const entry = this.pick(point)?.entry;
      if (entry?.surface) {
        return entry.surface.wheel(localPoint(entry, point), input);
      }
      return wheel?.(point, input) ?? false;
    };
    const click = board.hooks.overlayClick?.bind(board.hooks);
    board.hooks.overlayClick = (event) => this.click(event.point) || (click?.(event) ?? false);
    board.hooks.grab = (event) => {
      const start = {
        x: event.point.x - (event.total?.x ?? 0),
        y: event.point.y - (event.total?.y ?? 0),
      };
      const match = this.pick(start);
      return match ? this.drag(match.entry, start, match.node) : (grab?.(event) ?? null);
    };
  }

  private click(point: Point) {
    const match = this.pick(point);
    if (!match) {
      return false;
    }
    const { entry, node } = match;
    if (entry.surface?.click(localPoint(entry, point))) {
      return true;
    }
    const anchor = entry.anchors.find((item) => item === node);
    if (anchor) {
      this.activate(entry, anchor);
    } else {
      this.actions.choose(entry.entity.id);
    }
    return true;
  }

  private paint(ctx: CanvasRenderingContext2D, device: Matrix2D) {
    for (const entry of this.entries) {
      const view = draw(ctx, device, entry);
      if (entry.entity.id === this.actions.selected()) {
        outline(ctx, view, entry.size);
      }
    }
    this.links.paint(ctx, device);
    if (this.preview) {
      marker(ctx, device, this.preview);
    }
  }

  private activate(entry: Panel, anchor: ElementAnchor) {
    if (anchor.follow && this.follow(entry, anchor.follow)) {
      return;
    }
    if (anchor.open && this.editable) {
      const units = entry.nativeUnits;
      const { position, frame } = beside(entry, anchor.open.extent, this.entries);
      this.actions.addView?.({ entity: entry.entity, units, view: anchor.open, position });
      this.actions.reveal?.(frame);
    } else {
      anchor.activate?.();
    }
  }

  private follow(entry: Panel, follow: string) {
    const source = this.entries.find(
      (item) => item.target === entry.target && item.element?.focusAnchor?.(follow),
    );
    if (source) {
      const { x, y } = source.entity.worldPosition;
      const radius = Math.hypot(source.size.x, source.size.y) * source.units;
      this.actions.reveal?.({
        x: x - radius,
        y: y - radius,
        width: 2 * radius,
        height: 2 * radius,
      });
    }
    return !!source;
  }

  show(mounts: readonly ShownMount[]) {
    this.entries = mounts.map(panel);
    this.links.update(this.entries);
    this.board.render();
  }

  private key(point: Point) {
    const match = this.pick(point);
    if (!match) {
      return undefined;
    }
    return match.node ? cardKey(match.entry, match.node) : null;
  }

  private pick(start: Point) {
    for (const entry of [...this.entries].reverse()) {
      const point = localPoint(entry, start);
      const node = [...entry.nodes].reverse().find((item) => hit(item, point));
      if (node || (Math.abs(point.x) <= entry.size.x && Math.abs(point.y) <= entry.size.y)) {
        return { entry, node };
      }
    }
    return null;
  }

  private drag(entry: Panel, start: Point, node?: ElementNode) {
    const { entity } = entry;
    if (entry.surface) {
      const grab = entry.surface.grab(localPoint(entry, start));
      if (grab) {
        return {
          drag: (point: Point) => {
            grab.drag(localPoint(entry, point));
          },
          end: grab.end,
        };
      }
    }
    return {
      drag: (point: Point) => {
        if (this.editable) {
          this.preview = point;
        }
        this.board.render();
      },
      end: (cancelled = false) => {
        const point = this.preview;
        this.preview = undefined;
        this.board.render();
        if (cancelled || !point || !this.entries.includes(entry)) {
          return;
        }
        if (node) {
          this.drop(entry, node, { start, point });
        } else if (!entity.parentId && !entity.relativeTo) {
          this.actions.move(entity, {
            x: entity.position.x + point.x - start.x,
            y: entity.position.y + point.y - start.y,
          });
        }
      },
    };
  }

  private drop(entry: Panel, node: ElementNode, { start, point }: { start: Point; point: Point }) {
    const before = localPoint(entry, start);
    const after = localPoint(entry, point);
    const anchor = entry.anchors.find((item) => item === node);
    if (anchor) {
      if (anchor.offer && (Math.abs(after.x) > entry.size.x || Math.abs(after.y) > entry.size.y)) {
        this.actions.addView?.({
          entity: entry.entity,
          units: entry.nativeUnits,
          view: anchor.offer,
          position: point,
        });
      }
      return;
    }
    const position = {
      x: node.position.x + after.x - before.x,
      y: node.position.y + after.y - before.y,
    };
    this.actions.drop({
      mountId: entry.entity.id,
      node,
      to: {
        position,
        ...(node.rotation ? { rotation: { angle: turnOf(node.rotation) } } : {}),
      },
    });
  }
}

function marker(ctx: CanvasRenderingContext2D, device: Matrix2D, point: Point) {
  ctx.save();
  ctx.setTransform(device);
  ctx.fillStyle = "#0284c7";
  ctx.beginPath();
  ctx.arc(point.x, point.y, 6, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

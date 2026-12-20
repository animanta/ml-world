// Prepare both halves off-line. Only a host that can admit the pair and
// undo it as one operation may submit it. Ordinary mount edits never do so.
import { ChangeBuilder, invertChanges, ROOT_ID } from "ml-collab-codec";
import type { AuthoredBy, Table, NodeSpec } from "ml-collab-codec";
import {
  projectWorld,
  mountsOf,
  matchesPin,
  worldSchema,
  worldToSource,
} from "@canvas-ir/world-document";
import type { Mount, WorldSnapshot } from "@canvas-ir/world-document";
import { worldMountElement } from "@canvas-ir/world-example/mount";
import type { Point } from "canvas-ir";
import { BOARD_PROFILE, boardPoint, componentId } from "./board-state";
import { boardPin, isBoardPin } from "./board-components";
import { openBoardLayout } from "./board-layout";
import { drawingRoot } from "./drawing-root";
import { localPoint } from "./desk-tablets";
import { deskScale } from "./desk-transform";
import { reconnect } from "./sticker-links";
import { rootItem } from "./world-sync";

interface Snapshot {
  readonly target: string;
  readonly epoch: string;
  readonly revision: number;
  readonly writable: boolean;
  readonly table: Table;
  readonly author: AuthoredBy;
}

interface Pair {
  readonly host: Snapshot;
  readonly child: Snapshot;
}

interface Drop {
  readonly panel: string;
  readonly sticker: string;
  readonly destination: "host" | "child";
  /** New sticker centre in the parent desk's pixel coordinates. */
  readonly point: Point;
}

function board(table: Table) {
  const result = projectWorld(table);
  if (
    !result.ok ||
    result.value.profile !== BOARD_PROFILE ||
    result.value.units !== "px" ||
    result.value.space !== "2d"
  ) {
    throw new Error("Expected a pixel board");
  }
  return result.value;
}

function draft(snapshot: Snapshot) {
  if (!snapshot.writable) {
    throw new Error("Both boards must be writable");
  }
  const world = board(snapshot.table);
  const builder = new ChangeBuilder(snapshot.table, snapshot.author);
  return { world, builder, snapshot };
}

type Draft = ReturnType<typeof draft>;

function panelOf(host: Draft, child: Draft, id: string) {
  const mounts = mountsOf(host.world);
  const panel = mounts.get(id);
  if (
    !panel ||
    panel.ref.target !== child.snapshot.target ||
    panel.ref.revision !== undefined ||
    panel.ref.format !== worldSchema.id ||
    !matchesPin(panel.element, worldMountElement.declaration)
  ) {
    throw new Error("Expected a live view of this board");
  }
  return panel;
}

function panelSize(panel: Mount) {
  const { width, height } = panel.entity.parameters ?? {};
  if (!(numeric(width, 0) > 0 && numeric(height, 0) > 0)) {
    throw new Error("Invalid panel bounds");
  }
  return panel.entity;
}

function numeric(value: unknown, fallback: number) {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Invalid panel geometry");
  }
  return value;
}

function position(panel: Mount, drop: Drop, world: WorldSnapshot) {
  const entity = panelSize(panel);
  const parameters = entity.parameters ?? {};
  const scale = numeric(parameters.scale, 1);
  if (scale <= 0) {
    throw new Error("Invalid panel scale");
  }
  const local = localPoint(
    { entity, units: deskScale(entity), size: entity.extent ?? { x: 0, y: 0 } },
    drop.point,
  );
  const inside =
    Math.abs(local.x) <= (numeric(parameters.width, 0) * scale) / 2 &&
    Math.abs(local.y) <= (numeric(parameters.height, 0) * scale) / 2;
  if (inside !== (drop.destination === "child")) {
    throw new Error("Drop outside destination");
  }
  if (!inside) {
    return boardPoint(drop.point, world.y);
  }
  const sign = world.y === "down" ? -1 : 1;
  return {
    x: numeric(parameters.x, 0) + local.x / scale,
    y: numeric(parameters.y, 0) + (sign * local.y) / scale,
  };
}

const pin = boardPin("drawing");

function checkPin(draft: Draft) {
  const row = draft.builder.read(pin.id);
  if (row && (row.tag !== "component" || !isBoardPin(row) || row.props.package !== undefined)) {
    throw new Error("Incompatible drawing pin");
  }
  return row;
}

function requireDrawing(source: Draft, id: string) {
  const entity = source.world.entities.get(id);
  if (
    !checkPin(source) ||
    entity?.componentId !== pin.id ||
    !entity.extent ||
    !entity.drawingId ||
    entity.drawingId !== entity.fallbackId
  ) {
    throw new Error("Expected a measured native drawing");
  }
}

function sticker(source: Draft, id: string) {
  requireDrawing(source, id);
  const layout = openBoardLayout(worldToSource(source.snapshot.table));
  const drawing = layout.drawings?.find(
    (item) => componentId("drawing", drawingRoot(item).id) === id,
  );
  if (!drawing) {
    throw new Error("Unsupported drawing");
  }
  const root = drawingRoot(drawing);
  if (
    root.meta?.owner !== "world.stickers" ||
    root.meta.piece !== "sticker" ||
    root.id.includes(":")
  ) {
    throw new Error("Expected a sticker");
  }
  return root.id;
}

function checkIds(builder: ChangeBuilder, node: NodeSpec) {
  if (node.id && builder.read(node.id)) {
    throw new Error("Destination already contains this ID");
  }
  for (const child of node.children ?? []) {
    if (typeof child !== "string") {
      checkIds(builder, child);
    }
  }
}

function insert(target: Draft, node: NodeSpec, at: Point) {
  const { builder } = target;
  if (!checkPin(target)) {
    builder.insertNode(ROOT_ID, 0, pin);
  }
  checkIds(builder, node);
  if (!target.world.parameters) {
    builder.set(ROOT_ID, "parameters", { drawings: true });
  } else if (!target.world.parameters.drawings) {
    builder.set(ROOT_ID, ["parameters", "drawings"], true);
  }
  builder.insertNode(ROOT_ID, builder.read(ROOT_ID)?.children.length ?? 0, {
    ...node,
    props: { ...node.props, position: { x: at.x, y: at.y } },
  });
}

function changes({ snapshot, builder }: Draft) {
  const table = builder.current();
  board(table);
  openBoardLayout(worldToSource(table));
  return {
    target: snapshot.target,
    epoch: snapshot.epoch,
    revision: snapshot.revision,
    changes: builder.changes,
    inverse: invertChanges(builder.changes),
  };
}

function stillCurrent(before: Snapshot, now: Snapshot) {
  return (
    now.writable &&
    before.target === now.target &&
    before.epoch === now.epoch &&
    before.revision === now.revision &&
    before.table === now.table &&
    before.author.seq === now.author.seq &&
    before.author.replica === now.author.replica
  );
}

export function prepareStickerMove(pair: Pair, drop: Drop) {
  if (pair.host.target === pair.child.target || pair.host.table === pair.child.table) {
    throw new Error("Expected distinct boards");
  }
  if (!Number.isFinite(drop.point.x) || !Number.isFinite(drop.point.y)) {
    throw new Error("Expected a finite drop point");
  }
  const host = draft({ ...pair.host, author: { ...pair.host.author } });
  const child = draft({ ...pair.child, author: { ...pair.child.author } });
  const panel = panelOf(host, child, drop.panel);
  const source = drop.destination === "host" ? child : host;
  const target = drop.destination === "host" ? host : child;
  const name = sticker(source, drop.sticker);
  const at = position(panel, drop, target.world);
  insert(target, rootItem(source.snapshot.table, drop.sticker), at);
  source.builder.deleteNode(drop.sticker);
  reconnect(host, child, { name, drop, panel });
  const plan = { host: changes(host), child: changes(child) };
  return (current: Pair) => {
    if (
      !stillCurrent(host.snapshot, current.host) ||
      !stillCurrent(child.snapshot, current.child)
    ) {
      throw new Error("Board changed during transfer");
    }
    return plan;
  };
}

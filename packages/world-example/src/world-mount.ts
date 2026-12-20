// The first element that mounts a document in a World: another World, such as
// a board on a table in a room. Its items are the mounted World's top-level
// entities; a drag inside the space moves the entity in the mounted World's
// own document. `LocalWorlds` is a host's shelf of World documents open live
// in this page, for the Playground and tests; Animanta opens them through Shell.
import { mountedDrawing, movable } from "./mounted-drawing";
import {
  applyWorldChanges,
  moveEntity,
  projectWorld,
  worldSchema,
} from "@canvas-ir/world-document";
import { RecordingContext } from "canvas-ir";
import type { IRDocument } from "canvas-ir";
import type {
  ComponentDeclaration,
  EditOutcome,
  ElementEdit,
  ElementNode,
  ElementPackage,
  ElementPicture,
  LiveChange,
  LiveDocument,
  LiveDocumentSource,
  MountContext,
  MountedElement,
  WorldEntity,
  WorldPosition,
  WorldSnapshot,
} from "@canvas-ir/world-document";
import { ChangeBuilder, DiagnosticError } from "ml-collab-codec";
import type { JsonObject, Table } from "ml-collab-codec";

const positive = { type: "number", exclusiveMinimum: 0 } as const;

const number = { type: "number" } as const;

/**
 * A mounted World: how many of the mount's units one unit of the mounted
 * World is, and the size of its space in its own units. Since 1.1, `x` and
 * `y` name the mounted World's point at the space's centre (else its origin),
 * and `item` the size of an item whose own parameters give none.
 */
export const worldMountV1: ComponentDeclaration = {
  name: "canvas-ir.world-mount",
  declaration: "1.1.0",
  implementation: "1.1.0",
  properties: {
    type: "object",
    properties: {
      scale: positive,
      width: positive,
      height: positive,
      depth: positive,
      x: number,
      y: number,
      item: positive,
    },
    required: ["width", "height"],
    additionalProperties: false,
  },
};

/** The size of an item whose own parameters do not give one, in the mounted World's units, unless the mount says. */
const ITEM_SIZE = 40;

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && value > 0 ? value : fallback;
}

/**
 * How the mounted World maps onto the mount's axes: from its point at the
 * space's centre, scaled, with y turned up when the mounted World's y points
 * down; and how big an item with no size of its own is.
 */
interface Axes {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly center: { readonly x: number; readonly y: number };
  readonly item: number;
}

function mapped({ x, y, z = 0 }: WorldPosition, axes: Axes): WorldPosition {
  return { x: (x - axes.center.x) * axes.x, y: (y - axes.center.y) * axes.y, z: z * axes.z };
}

function unmapped({ x, y, z = 0 }: WorldPosition, axes: Axes): WorldPosition & { z: number } {
  return { x: x / axes.x + axes.center.x, y: y / axes.y + axes.center.y, z: z / axes.z };
}

function coordinate(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function cardSize(entity: WorldEntity, fallback: number) {
  const size = entity.parameters ?? {};
  return {
    x: numberOr(entity.extent?.x, numberOr(size.width, fallback) / 2),
    y: numberOr(entity.extent?.y, numberOr(size.height, fallback) / 2),
  };
}

function nodeOf(entity: WorldEntity, axes: Axes, allowed: boolean): ElementNode {
  const half = cardSize(entity, axes.item);
  const { rotation } = entity;
  return {
    id: entity.id,
    label: entity.kind,
    position: mapped(entity.position, axes),
    ...(rotation === undefined ? {} : { rotation }),
    extent: { x: half.x * axes.x, y: half.y * axes.x, z: 0 },
    move: allowed ? "free" : "fixed",
  };
}

/** Card colors, fill and edge, picked by an item's kind so items of one kind match. */
const CARD_COLORS: readonly (readonly [string, string])[] = [
  ["#fef3c7", "#d97706"],
  ["#e0f2fe", "#0284c7"],
  ["#ede9fe", "#7c3aed"],
  ["#dcfce7", "#16a34a"],
  ["#fce7f3", "#db2777"],
];

function colorsOf(kind = ""): readonly [string, string] {
  let hash = 0;
  for (let at = 0; at < kind.length; at += 1) {
    hash = (hash * 31 + kind.charCodeAt(at)) >>> 0;
  }
  return CARD_COLORS[hash % CARD_COLORS.length] ?? ["#ffffff", "#64748b"];
}

/**
 * An item as a card of its size, colored by its kind, drawn around its own
 * origin. It carries no text, so it draws the same wherever it is recorded;
 * the host writes labels.
 */
function card(node: ElementNode): IRDocument {
  const { x: halfWidth, y: halfHeight } = node.extent;
  const [fill, edge] = colorsOf(node.label);
  const context = new RecordingContext();
  context.fillStyle = fill;
  context.strokeStyle = edge;
  context.lineWidth = Math.max(halfWidth, halfHeight) / 20;
  context.fillRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
  context.strokeRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
  return context.getDocument();
}

class MountedWorld implements MountedElement {
  private readonly stop: () => void;

  constructor(
    private readonly document: LiveDocument,
    private readonly parameters: JsonObject,
    changed: () => void,
  ) {
    this.stop = document.subscribe(changed);
  }

  private get scale(): number {
    return numberOr(this.parameters.scale, 1);
  }

  private axes(down: boolean): Axes {
    const { parameters, scale } = this;
    return {
      x: scale,
      y: down ? -scale : scale,
      z: scale,
      center: { x: coordinate(parameters.x), y: coordinate(parameters.y) },
      item: numberOr(parameters.item, ITEM_SIZE),
    };
  }

  space(): WorldPosition {
    const { parameters, scale } = this;
    const half = (key: string) => (numberOr(parameters[key], 0) * scale) / 2;
    return { x: half("width"), y: half("height"), z: half("depth") };
  }

  nodes(): readonly ElementNode[] {
    const world = projectWorld(this.document.table());
    if (!world.ok) {
      return [];
    }
    return this.items(world.value);
  }

  private items(world: WorldSnapshot) {
    const axes = this.axes(world.y === "down");
    return [...world.entities.values()]
      .filter((entity) => entity.parentId === undefined)
      .map((entity) => nodeOf(entity, axes, this.document.writable && movable(world, entity)));
  }

  /** Draw measured vector art at item scale and use cards for other entities. */
  draw(): ElementPicture {
    const world = projectWorld(this.document.table());
    if (!world.ok) {
      return {};
    }
    const nodes = new Map<string, IRDocument>();
    for (const node of this.items(world.value)) {
      nodes.set(node.id, mountedDrawing(world.value, node.id, this.scale) ?? card(node));
    }
    return { nodes };
  }

  edit(edit: ElementEdit): EditOutcome {
    if (edit.type !== "move") {
      return { ok: false, reason: `A mounted World has no action ${edit.name}` };
    }
    const world = projectWorld(this.document.table());
    if (!world.ok) {
      return { ok: false, reason: "The mounted World does not open" };
    }
    const entity = world.value.entities.get(edit.node);
    if (!entity || !movable(world.value, entity)) {
      return { ok: false, reason: "This item cannot move in this view" };
    }
    const { x, y, z } = unmapped(edit.to.position, this.axes(world.value.y === "down"));
    const to = world.value.space === "2d" ? { x, y } : { x, y, z };
    return this.document.edit((builder) => {
      moveEntity(builder, edit.node, to);
    });
  }

  dispose(): void {
    this.stop();
  }
}

/**
 * Mount parameters that show all of a World's top-level entities, with a
 * margin, on a space whose longer side is `longest` of the mount's units.
 */
export function fitWorldMount(world: WorldSnapshot, longest: number): JsonObject {
  const at = [...world.entities.values()]
    .filter((entity) => entity.parentId === undefined)
    .flatMap(itemBounds);
  if (!at.length) {
    return { width: 640, height: 400, scale: longest / 640 };
  }
  const across = at.map(({ x }) => x);
  const down = at.map(({ y }) => y);
  const [left, right, top, bottom] = [
    Math.min(...across),
    Math.max(...across),
    Math.min(...down),
    Math.max(...down),
  ];
  // Room around the outermost items, and a floor so a lone item is not huge.
  const margin = Math.max(right - left, bottom - top, ITEM_SIZE * 4) * 0.1;
  const width = right - left + margin * 2;
  const height = bottom - top + margin * 2;
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width,
    height,
    scale: longest / Math.max(width, height),
    item: Math.max(width, height) / 20,
  };
}

/** The element package for `canvas-ir.world-mount`. */
export const worldMountElement: ElementPackage = {
  declaration: worldMountV1,
  formats: [worldSchema.id],
  modes: ["edit", "present", "render"],
  mount: (context: MountContext) =>
    new MountedWorld(context.document, context.parameters, () => {
      context.changed();
    }),
};

function failure(error: unknown): EditOutcome {
  if (error instanceof DiagnosticError) {
    return { ok: false, reason: error.message };
  }
  throw error;
}

/** One World document open live in this page. */
class LocalWorld implements LiveDocument {
  readonly format = worldSchema.id;

  readonly formatVersion = worldSchema.version;

  private readonly listeners = new Set<(change: LiveChange) => void>();

  private seq = 0;

  constructor(
    private current: Table,
    readonly writable: boolean,
    private readonly replica: string,
  ) {}

  table(): Table {
    return this.current;
  }

  edit(write: (builder: ChangeBuilder) => void): EditOutcome {
    if (!this.writable) {
      return { ok: false, reason: "This document is read-only for you" };
    }
    this.seq += 1;
    const builder = new ChangeBuilder(this.current, { replica: this.replica, seq: this.seq });
    try {
      write(builder);
      this.current = applyWorldChanges(this.current, builder.changes);
    } catch (error) {
      return failure(error);
    }
    for (const listener of this.listeners) {
      listener({ from: "here" });
    }
    return { ok: true };
  }

  subscribe(listener: (change: LiveChange) => void): () => void {
    // Each subscription is its own entry, so two mounts with the same callback each hear changes and stop separately.
    const entry = (change: LiveChange) => {
      listener(change);
    };
    this.listeners.add(entry);
    return () => this.listeners.delete(entry);
  }
}

/**
 * World documents a page holds and opens live by target, each readable or
 * writable for this viewer. Every mount of the same target shares one open
 * document, so an edit through one mount shows in the others.
 */
export class LocalWorlds implements LiveDocumentSource {
  private readonly worlds = new Map<string, LocalWorld>();

  constructor(private readonly replica = "local") {}

  add(target: string, table: Table, access: "read" | "write" = "write"): void {
    this.worlds.set(target, new LocalWorld(table, access === "write", this.replica));
  }

  open(target: string): LiveDocument | "missing" {
    return this.worlds.get(target) ?? "missing";
  }
}

/** Keep the full footprint of turned, measured items inside a new mount. */
function itemBounds(entity: WorldEntity) {
  const { position, rotation } = entity;
  const extent = cardSize(entity, 0);
  if (!extent.x && !extent.y) {
    return [position];
  }
  const angle = rotation && "angle" in rotation ? rotation.angle : 0;
  const cosine = Math.abs(Math.cos(angle));
  const sine = Math.abs(Math.sin(angle));
  const dx = extent.x * cosine + extent.y * sine;
  const dy = extent.y * cosine + extent.x * sine;
  return [
    { x: position.x - dx, y: position.y - dy },
    { x: position.x + dx, y: position.y + dy },
  ];
}

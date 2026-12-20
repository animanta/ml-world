import { setup } from "./sandbox-setup";
import { isFills } from "./paint-state";
import { restoreFrame } from "./board-frames";
import type { IRDocument } from "canvas-ir";
import { openWorldSource, projectWorld, worldToJson } from "@canvas-ir/world-document";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import { validateSample } from "./sample-instance";
import type { SampleInstance } from "./sample-instance";
import { drawingId, validateDrawingIds, validateWidgetDrawingIds } from "./drawing-root";
import { outsideProfile, restoreEntry } from "./board-restore";
import { BOARD_COMPONENTS, isBoardPin } from "./board-components";
import { readTyped } from "./board-typed";
import { componentStatus } from "@canvas-ir/world-document";
import type { ComponentStatus, WorldEntity } from "@canvas-ir/world-document";

function isVisibility(value: unknown): value is Record<string, boolean> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every((item: unknown) => typeof item === "boolean")
  );
}

export { listSampleComponents } from "./sample-instance";

export { saveBoardLayout } from "./board-source";

import { BOARD_PROFILE, BOARD_PROFILE_V1, PLAYGROUND_BOARD_ID, emptyLayout } from "./board-state";
import type { Layout, PreservedBoard, WorldNode } from "./board-state";

export {
  emptyLayout,
  materializeBoard,
  readBoardComponent,
  readLegacyLayout,
  writePelicanAutoplay,
  writeMorphBlend,
  writeTextFlow,
  writeSampleText,
  writeChartVisits,
  writeChartVisit,
  writeChartVisitEdits,
  listBoardSamples,
  removeBoardSample,
  writeSamplePosition,
} from "./board-state";

export type { Layout } from "./board-state";

/** Add a component reference to the authored board without mounting it. */
export function addBoardSample(layout: Layout, input: SampleInstance): string {
  const instance = validateSample(input);
  const { id } = instance;
  if (Object.hasOwn(layout.samples, id)) {
    throw new Error(`The board already has a sample with ID ${id}`);
  }
  if (layout.drawings?.some((drawing) => drawingId(drawing) === id)) {
    throw new Error(`Drawing and sample share ID ${id}`);
  }
  layout.samples[id] = instance;
  return id;
}

/** Something in an opened file that the board keeps but does not show. */
export interface BoardNote {
  readonly id?: string;
  readonly tag: string;
  readonly reason: string;
}

export interface OpenedBoard {
  readonly layout: Layout;
  /** Content outside the board profile: kept, written back on save, not shown. */
  readonly notes: readonly BoardNote[];
}

function openWorld(source: string) {
  const table = openWorldSource(source);
  if (!table.ok) {
    throw new Error(table.diagnostics.map(({ message }) => message).join("\n"));
  }
  const world = projectWorld(table.value);
  if (!world.ok) {
    throw new Error(world.diagnostics.map(({ message }) => message).join("\n"));
  }
  if (world.value.space !== "2d") {
    throw new Error(`Expected a 2D board; ${world.value.id} is a 3D World`);
  }
  return { table: table.value, world: world.value };
}

class BoardReader {
  readonly layout = emptyLayout();

  readonly notes: BoardNote[] = [];

  readonly preserved: PreservedBoard = { nodes: [] };

  private readonly sandboxIds = new Set<string>();

  private readonly consumed = new Set<string>();

  private readonly statuses: ReadonlyMap<string, ComponentStatus>;

  constructor(private readonly world: WorldSnapshot) {
    this.statuses = componentStatus(world, BOARD_COMPONENTS);
    const pieces = setup(world);
    if (pieces) {
      this.layout.sandbox = pieces;
      this.sandboxIds.add("pin:body");
      for (const piece of pieces) {
        this.sandboxIds.add(piece.id);
        this.sandboxIds.add("pin:" + piece.kind);
      }
    }
    if (world.defaultCameraId !== undefined) {
      this.preserved.defaultCamera = world.defaultCameraId;
    }
    if (world.id !== PLAYGROUND_BOARD_ID) {
      this.preserved.rootId = world.id;
    }
  }

  readRoot(): void {
    this.readAxis();
    const { profile } = this.world;
    if (profile !== undefined && profile !== BOARD_PROFILE && profile !== BOARD_PROFILE_V1) {
      this.notes.push({ tag: "world", reason: `profile ${profile} is read as ${BOARD_PROFILE}` });
    }
    for (const [key, value] of Object.entries(this.world.parameters ?? {})) {
      this.readParameter(key, value);
    }
  }

  private readAxis(): void {
    const { units, y } = this.world;
    if (units === "m" || (y === "up" && units !== "px")) {
      throw new Error("Board conversion requires explicit pixel units for this coordinate system");
    }
    if (y === "up") {
      this.layout.axis = y;
    }
  }

  private readParameter(key: string, value: unknown): void {
    if (key === "inventory" || key === "drawings" || key === "forceGraph") {
      this.readFlag(key, value);
    } else if (key === "paintFills" && isFills(value)) {
      this.layout.paintFills = value;
    } else if (key === "removed") {
      this.readRemoved(value);
    } else {
      this.readView(key, value);
    }
  }

  private readView(key: string, value: unknown): void {
    if (key === "openDemos" && isVisibility(value)) {
      this.layout.openDemos = value;
    } else if (key === "tableOrder" && typeof value === "string") {
      this.layout.tableOrder = value;
    } else if (key === "room") {
      this.layout.room = value;
    } else {
      (this.preserved.parameters ??= {})[key] = value;
      this.notes.push({ tag: "world", reason: `the board does not read the ${key} parameter` });
    }
  }

  private readFlag(key: "inventory" | "drawings" | "forceGraph", value: unknown): void {
    if (value !== true) {
      throw new Error(`Invalid board parameter ${key}`);
    }
    if (key !== "drawings") {
      this.layout[key] = true;
    } else {
      this.layout.drawings ??= [];
    }
  }

  private readRemoved(value: unknown): void {
    if (!Array.isArray(value) || !value.every((name) => typeof name === "string")) {
      throw new Error("Invalid board parameter removed");
    }
    this.layout.removed.push(...value);
  }

  private readonly boardPins: WorldNode[] = [];

  readNode(node: WorldNode): void {
    if (node.id && this.sandboxIds.has(node.id)) {
      this.preserved.nodes.push(node);
      return;
    }
    // The board writes the pins of the components it saves again.
    if (node.tag === "component" && isBoardPin(node)) {
      this.boardPins.push(node);
      return;
    }
    const reason = this.read(node);
    if (reason !== undefined) {
      this.preserved.nodes.push(node);
      this.placeholder(node.id ?? "");
      this.notes.push({ ...(node.id === undefined ? {} : { id: node.id }), tag: node.tag, reason });
    }
  }

  private placeholder(id: string) {
    const entity = this.world.entities.get(id);
    if (!entity || entity.documentId) {
      return;
    }
    const drawing = entity.fallbackId === entity.drawingId ? this.drawingOf(entity) : undefined;
    if (drawing || entity.extent) {
      (this.preserved.placeholders ??= []).push({ entity, ...(drawing ? { drawing } : {}) });
    }
  }

  private read(node: WorldNode): string | undefined {
    const entity = node.tag === "entity" ? this.world.entities.get(node.id ?? "") : undefined;
    if (!entity) {
      return `<${node.tag}> is not a board element`;
    }
    const drawing = this.drawingOf(entity);
    const read =
      entity.componentId === undefined ? { entity, drawing } : this.typed(entity, drawing);
    if (typeof read === "string") {
      return read;
    }
    const reason = outsideProfile(read.entity, node);
    if (reason === undefined) {
      const position = restoreFrame(this.layout, entity);
      this.consumed.add(entity.id);
      restoreEntry(this.layout, { ...read.entity, position }, read.drawing);
    }
    return reason;
  }

  private drawingOf({ drawingId }: WorldEntity): IRDocument | undefined {
    return drawingId === undefined ? undefined : this.world.drawings.get(drawingId)?.document;
  }

  /** A profile 2 element, read when its pinned component is installed and its data is valid. */
  private typed(entity: WorldEntity, drawing?: IRDocument) {
    const status = this.statuses.get(entity.id);
    if (status?.state === "invalid") {
      return `its ${status.pin.name} data is invalid: ${status.problems.join("; ")}`;
    }
    if (status && status.state !== "supported") {
      return status.reason;
    }
    return readTyped(entity, status?.pin.name, drawing);
  }

  /** Keep canonical pins referenced only inside opaque subtrees as well. */
  private retainPins(): void {
    const kinds = new Set<string>();
    for (const entity of this.world.entities.values()) {
      if (!this.consumed.has(entity.id) && entity.componentId) {
        kinds.add(entity.componentId);
      }
    }
    const required = this.boardPins.filter((node) => node.id && kinds.has(node.id));
    this.preserved.nodes.unshift(...required);
  }

  finish(): OpenedBoard {
    this.retainPins();
    const { layout, preserved } = this;
    validateDrawingIds(layout.drawings ?? [], [
      ...Object.keys(layout.samples),
      ...Object.keys(layout.works),
    ]);
    validateWidgetDrawingIds(layout.drawings ?? [], Object.keys(layout.widgets));
    if (
      preserved.rootId !== undefined ||
      preserved.defaultCamera ||
      preserved.parameters ||
      preserved.nodes.length
    ) {
      layout.preserved = preserved;
    }
    return { layout, notes: this.notes };
  }
}

function isNode(item: unknown): item is WorldNode {
  return typeof item === "object" && item !== null;
}

/**
 * Open a pixel World or a legacy board. Content of the board profile is read;
 * anything else is kept as it is, reported in `notes` and written back on
 * save. A 3D World or invalid board content is refused.
 */
export function openBoard(source: string): OpenedBoard {
  const { table, world } = openWorld(source);
  const reader = new BoardReader(world);
  reader.readRoot();
  for (const node of (worldToJson(table).root.content ?? []).filter(isNode)) {
    reader.readNode(node as WorldNode);
  }
  return reader.finish();
}

export function openBoardLayout(source: string): Layout {
  return openBoard(source).layout;
}

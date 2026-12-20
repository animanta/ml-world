import type { SandboxPiece } from "../physics-scene";
import type { WorldEntity } from "@canvas-ir/world-document";
import type { IRDocument, Point } from "canvas-ir";
import type { WorkPlacement } from "./work-placement";
import { morphBlend } from "./board-widgets";
import type { MorphWidget } from "./board-widgets";
import type { SampleInstance } from "./sample-instance";
import {
  withChartVisit,
  withChartVisitEdits,
  withChartVisits,
  withSamplePosition,
  withSampleText,
} from "./sample-instance";
import type { ChartVisitEdit } from "../chart-data";
import { WRAPPED_SAMPLE, validateTextFlow } from "../text-flow";
import type { TextFlow } from "../text-flow";

export const PLAYGROUND_BOARD_ID = "playground-board";

/** The World profile the board reads and writes: pixels, y down, native drawings. */
export const BOARD_PROFILE = "canvas-ir.board@2";

/** The first board profile: category kinds, the component in `parameters`. Still read. */
export const BOARD_PROFILE_V1 = "canvas-ir.board@1";

/** A World element as it is saved, kept verbatim when the board does not support it. */
export interface WorldNode {
  readonly tag: string;
  readonly id?: string;
  readonly props: { readonly [key: string]: unknown };
  readonly content?: readonly unknown[];
}

/** Canvas items are laid out from their corner. World stores the centre of a measured item. */
export interface BoardFrame {
  readonly extent?: Point;
  readonly fallback?: string;
  readonly drawingCenter?: Point;
}

export interface BoardPlaceholder {
  readonly entity: WorldEntity;
  readonly drawing?: IRDocument;
}

/** What an opened file held outside the board profile, written back unchanged on save. */
export interface PreservedBoard {
  /** The file's root ID when it is not the Playground board's. */
  rootId?: string;
  defaultCamera?: string;
  /** Root parameters the board does not read. */
  parameters?: { [key: string]: unknown };
  nodes: WorldNode[];
  placeholders?: BoardPlaceholder[];
}

export interface Layout {
  version: 1;
  frames?: Record<string, BoardFrame>;
  axis?: "up";
  inventory: boolean;
  morphBlend?: number;
  pelicanAutoplay?: boolean;
  textFlow?: TextFlow;
  widgets: Record<string, MorphWidget>;
  samples: Record<string, SampleInstance>;
  works: Record<string, WorkPlacement>;
  content: Record<string, Point>;
  windows: Record<string, Point>;
  forceGraph?: boolean;
  sandbox?: readonly SandboxPiece[];
  tableOrder?: string;
  paintFills?: Record<string, boolean>;
  openDemos?: Record<string, boolean>;
  icons: Record<string, Point>;
  removed: string[];
  /** The 3D room around the board, as the room last left it (see room-keep.ts); kept as saved. */
  room?: unknown;
  drawings: IRDocument[] | null;
  preserved?: PreservedBoard;
}

/** A reflection is its own inverse. Component-local Canvas IR remains in pixels. */
export function boardPoint(point: Point, axis?: "up" | "down"): Point {
  return axis === "up" && point.y !== 0 ? { x: point.x, y: -point.y } : point;
}

export const placementKinds = ["content", "windows", "icons"] as const;

export type PlacementKind = (typeof placementKinds)[number];

export function emptyLayout(): Layout {
  return {
    version: 1,
    inventory: false,
    widgets: {},
    samples: {},
    works: {},
    content: {},
    windows: {},
    icons: {},
    removed: [],
    drawings: null,
  };
}

export function readLegacyLayout(raw: string | null): Layout {
  const value = JSON.parse(raw ?? "null") as Partial<Layout> | null;
  return value?.version === 1 ? { ...emptyLayout(), ...value } : emptyLayout();
}

type PlacementDefaults = Readonly<Record<PlacementKind, Readonly<Record<string, Point>>>>;

function authoredPositions(
  defaults: Readonly<Record<string, Point>>,
  saved: Record<string, Point>,
) {
  return Object.fromEntries(
    Object.entries({ ...defaults, ...saved }).map(([name, { x, y }]) => [name, { x, y }]),
  );
}

/** Resolve old placement overrides once. Later opens use the authored inventory. */
export function materializeBoard(layout: Layout, baseline: PlacementDefaults): Layout {
  return layout.inventory
    ? layout
    : {
        ...layout,
        inventory: true,
        content: authoredPositions(baseline.content, layout.content),
        icons: authoredPositions(baseline.icons, layout.icons),
        windows: authoredPositions(baseline.windows, layout.windows),
      };
}

export function componentId(kind: string, name: string): string {
  return `${kind}:${encodeURIComponent(name)}`;
}

interface BoardComponent {
  id: string;
  kind: PlacementKind | "widget" | "sample";
  component: string;
  position: Point;
  blend?: number;
  autoplay?: boolean;
  flow?: TextFlow;
  margin?: number;
  fontSize?: number;
  text?: string;
  visits?: readonly number[];
}

function readPlacement(layout: Layout, id: string): BoardComponent | undefined {
  for (const kind of placementKinds) {
    const found = Object.entries(layout[kind]).find(([name]) => componentId(kind, name) === id);
    if (!found) {
      continue;
    }
    const [component, position] = found;
    if (kind === "content" && layout.removed.includes(component)) {
      return undefined;
    }
    return {
      id,
      kind,
      component,
      position: { ...position },
      ...placementSettings(layout, kind, component),
    };
  }
}

export function readBoardComponent(layout: Layout, id: string): BoardComponent | undefined {
  const sample = Object.hasOwn(layout.samples, id) ? layout.samples[id] : undefined;
  if (sample) {
    const { visits, flow, ...rest } = sample;
    return {
      ...rest,
      ...(flow ? { flow: { ...flow } } : {}),
      kind: "sample",
      position: { ...sample.position },
      ...(visits ? { visits: [...visits] } : {}),
    };
  }
  const widget = Object.hasOwn(layout.widgets, id) ? layout.widgets[id] : undefined;
  if (widget) {
    return { ...widget, kind: "widget", position: { ...widget.position } };
  }
  return readPlacement(layout, id);
}

export function sampleForEdit(layout: Layout, id: string): SampleInstance {
  const sample = Object.hasOwn(layout.samples, id) ? layout.samples[id] : undefined;
  if (!sample) {
    throw new Error(`The board has no sample with ID ${id}`);
  }
  return sample;
}

export function listBoardSamples(layout: Layout): string[] {
  return Object.keys(layout.samples);
}

export function writeSamplePosition(layout: Layout, id: string, position: Point): void {
  layout.samples[id] = withSamplePosition(sampleForEdit(layout, id), position);
}

export function removeBoardSample(layout: Layout, id: string): boolean {
  if (!Object.hasOwn(layout.samples, id)) {
    return false;
  }
  return Reflect.deleteProperty(layout.samples, id);
}

export function writeSampleText(layout: Layout, id: string, text?: string): void {
  layout.samples[id] = withSampleText(sampleForEdit(layout, id), text);
}

export function writeChartVisits(layout: Layout, id: string, visits?: readonly number[]): void {
  layout.samples[id] = withChartVisits(sampleForEdit(layout, id), visits);
}

export function writeChartVisit(layout: Layout, id: string, edit: ChartVisitEdit): void {
  layout.samples[id] = withChartVisit(sampleForEdit(layout, id), edit);
}

export function writeChartVisitEdits(
  layout: Layout,
  id: string,
  edits: readonly ChartVisitEdit[],
): void {
  layout.samples[id] = withChartVisitEdits(sampleForEdit(layout, id), edits);
}

export function writeMorphBlend(layout: Layout, blend: unknown, id = "icons:morph"): void {
  const value = morphBlend(blend);
  const widget = Object.hasOwn(layout.widgets, id) ? layout.widgets[id] : undefined;
  if (widget) {
    layout.widgets[id] = { ...widget, blend: value };
    return;
  }
  if (id !== "icons:morph" || !Object.hasOwn(layout.icons, "morph")) {
    throw new Error(`The board has no Morph widget with ID ${id}`);
  }
  layout.morphBlend = value;
}

export function writePelicanAutoplay(layout: Layout, autoplay: unknown): void {
  if (typeof autoplay !== "boolean" || !Object.hasOwn(layout.icons, "pelican")) {
    throw new Error("Pelican autoplay requires its icon and a boolean");
  }
  layout.pelicanAutoplay = autoplay;
}

export function placementSettings(layout: Layout, kind: PlacementKind, name: string) {
  if (componentId(kind, name) === "icons:pelican" && layout.pelicanAutoplay !== undefined) {
    return { autoplay: layout.pelicanAutoplay };
  }
  const blend = componentId(kind, name) === "icons:morph" ? layout.morphBlend : undefined;
  const flow = kind === "content" && name === WRAPPED_SAMPLE ? layout.textFlow : undefined;
  return { ...(blend === undefined ? {} : { blend }), ...flow };
}

export function hasWrappedSample(layout: Layout): boolean {
  return Object.hasOwn(layout.content, WRAPPED_SAMPLE) && !layout.removed.includes(WRAPPED_SAMPLE);
}

export function writeTextFlow(layout: Layout, settings: TextFlow): TextFlow {
  if (!hasWrappedSample(layout)) {
    throw new Error("The board has no Text around shapes sample");
  }
  layout.textFlow = validateTextFlow(settings);
  return layout.textFlow;
}

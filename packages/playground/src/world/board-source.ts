import { localDrawing, placeEntry } from "./board-frames";
import { groupMemberId } from "canvas-ir";
import type { IRDocument, Point } from "canvas-ir";
import { drawingJson, openWorldJson, worldSchema, worldToSource } from "@canvas-ir/world-document";
import type { TextFlow } from "../text-flow";
import {
  BOARD_PROFILE,
  PLAYGROUND_BOARD_ID,
  componentId,
  placementKinds,
  placementSettings,
} from "./board-state";
import type { Layout, WorldNode } from "./board-state";
import { drawingId, validateDrawingIds } from "./drawing-root";
import { boardPin, pinId, sampleKind } from "./board-components";
import { connectorOf, toLink } from "./board-links";
import type { LinkParameters } from "./board-links";
import { placedKind } from "./board-typed";

type EntryParameters = {
  text?: string;
  target?: string;
  visits?: readonly number[];
  blend?: number;
  autoplay?: boolean;
  demo?: string;
} & Partial<TextFlow>;

/** An element saved under the component it is: `kind` and its pin name it, the ID places it. */
interface Entry {
  readonly id: string;
  readonly kind: string;
  readonly position: Point;
  readonly parameters?: EntryParameters | LinkParameters;
}

function entry({ id, kind, position, parameters = {} }: Entry) {
  return {
    tag: "entity",
    id,
    props: {
      kind,
      component: pinId(kind),
      position,
      ...(Object.keys(parameters).length ? { parameters } : {}),
    },
    content: [] as unknown[],
  };
}

function placed(category: string, name: string, rest: Omit<Entry, "id" | "kind">) {
  const kind = placedKind(category, name);
  if (kind === undefined) {
    throw new Error(`The board cannot save ${category} ${name}`);
  }
  return entry({ id: componentId(category, name), kind, ...rest });
}

/**
 * World element IDs are unique across the file, so each group and operation
 * is saved under its scene ID: its root's name, a slash, its own name.
 */
export function resolveDrawing(drawing: IRDocument): IRDocument {
  const root = drawingId(drawing);
  const resolve = (id: string) => groupMemberId(root, id);
  return {
    ...drawing,
    ...(drawing.groups
      ? {
          groups: drawing.groups.map((group) => ({
            ...group,
            id: resolve(group.id),
            ...(group.parent === undefined ? {} : { parent: resolve(group.parent) }),
          })),
        }
      : {}),
    ops: drawing.ops.map((op) => ({
      ...op,
      id: resolve(op.id),
      ...(op.group === undefined ? {} : { group: resolve(op.group) }),
    })),
  };
}

function drawingEntry(drawing: IRDocument, layout: Layout) {
  const name = drawingId(drawing);
  const connector = connectorOf(drawing);
  const link = connector ? toLink(drawing, connector) : undefined;
  const category = link ? "link" : "drawing";
  const id = componentId(category, name);
  const local = localDrawing(link?.drawing ?? drawing, layout, id);
  return {
    ...entry({ id, kind: category, position: { x: 0, y: 0 }, parameters: link?.parameters ?? {} }),
    content: [drawingJson(`${id}/ir`, resolveDrawing(local))],
  };
}

function demoSettings(layout: Layout) {
  return {
    ...(layout.forceGraph ? { forceGraph: true } : {}),
    ...(layout.paintFills ? { paintFills: layout.paintFills } : {}),
    ...(layout.tableOrder ? { tableOrder: layout.tableOrder } : {}),
    ...(layout.openDemos ? { openDemos: layout.openDemos } : {}),
  };
}

function rootParameters(layout: Layout) {
  const parameters = {
    ...layout.preserved?.parameters,
    ...demoSettings(layout),
    ...(layout.inventory ? { inventory: true } : {}),
    ...(layout.drawings ? { drawings: true } : {}),
    ...(layout.removed.length ? { removed: layout.removed } : {}),
    ...(layout.room === undefined ? {} : { room: layout.room }),
  };
  return Object.keys(parameters).length ? { parameters } : {};
}

function placementEntries(layout: Layout) {
  return placementKinds.flatMap((category) =>
    Object.entries(layout[category]).map(([name, position]) => {
      const demo = category === "content" ? {} : { demo: name };
      const settings = placementSettings(layout, category, name);
      return placed(category, name, { position, parameters: { ...demo, ...settings } });
    }),
  );
}

function componentEntries(layout: Layout) {
  const widgets = Object.values(layout.widgets).map(({ id, position, blend }) =>
    entry({ id, kind: "morph", position, parameters: { blend } }),
  );
  const samples = Object.values(layout.samples).map(
    ({ id, component, position, text, visits, flow }) =>
      entry({
        id,
        kind: sampleKind(component) ?? component,
        position,
        parameters: {
          ...flow,
          ...(text === undefined ? {} : { text }),
          ...(visits === undefined ? {} : { visits }),
        },
      }),
  );
  const works = Object.values(layout.works).map(({ id, position, target }) =>
    entry({ id, kind: "work", position, parameters: { target } }),
  );
  return [...placementEntries(layout), ...widgets, ...samples, ...works];
}

/** One pin for each component the saved elements use, before them. */
function pins(entries: readonly { props: { kind: string } }[], nodes: readonly WorldNode[]) {
  const kinds = new Set(entries.map(({ props }) => props.kind));
  const kept = new Set(nodes.filter((node) => node.tag === "component").map((node) => node.id));
  return [...kinds]
    .sort()
    .map(boardPin)
    .filter((pin) => !kept.has(pin.id));
}

export function saveBoardLayout(layout: Layout): string {
  const drawings = layout.drawings ?? [];
  validateDrawingIds(drawings, [...Object.keys(layout.samples), ...Object.keys(layout.works)]);
  const entries = [
    ...componentEntries(layout),
    ...drawings.map((drawing) => drawingEntry(drawing, layout)),
  ];
  const opaque = layout.preserved?.nodes ?? [];
  for (const item of entries) {
    Object.assign(item.props, placeEntry(layout, item.id, item.props.position));
  }
  const table = openWorldJson({
    schemaId: worldSchema.id,
    schemaVersion: worldSchema.version,
    root: {
      tag: "world",
      id: layout.preserved?.rootId ?? PLAYGROUND_BOARD_ID,
      props: boardProperties(layout),
      content: [...pins(entries, opaque), ...entries, ...opaque],
    },
  });
  if (!table.ok) {
    throw new Error(table.diagnostics.map(({ message }) => message).join("\n"));
  }
  return worldToSource(table.value);
}

function boardProperties(layout: Layout) {
  return {
    version: worldSchema.version,
    space: "2d",
    profile: BOARD_PROFILE,
    units: "px",
    y: layout.axis ?? "down",
    ...(layout.preserved?.defaultCamera ? { defaultCamera: layout.preserved.defaultCamera } : {}),
    ...rootParameters(layout),
  };
}

import { ROOT_ID } from "ml-collab-codec";
import type { Diagnostic, Result, Table, TableNode } from "ml-collab-codec";
import { diagnostic } from "./model";
import type { WorldLayout, WorldMeasure } from "./model";

type Box = { left: number; top: number; width: number; height: number };

type Run = Extract<WorldMeasure, { width: number }>;

type Cue = Extract<WorldMeasure, { start: number }>;

function keys(value: object, allowed: string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

const dimensions = {
  flow: ["width"],
  grid: ["width", "height", "columns"],
  track: ["scale", "height"],
  list: [],
};

function valid(layout: WorldLayout) {
  const fields = dimensions[layout.mode];
  const values: Readonly<Record<string, number | string>> = layout;
  return (
    keys(layout, ["mode", "gap", ...fields]) && fields.every((field) => Number(values[field]) > 0)
  );
}

function run(value: WorldMeasure | undefined): value is Run {
  return !!value && "width" in value && "height" in value && keys(value, ["width", "height"]);
}

function cue(value: WorldMeasure | undefined): value is Cue {
  return (
    !!value && "start" in value && "duration" in value && keys(value, ["start", "duration", "lane"])
  );
}

class Lines {
  private left = 0;

  private top = 0;

  private height = 0;

  private count = 0;

  place(layout: WorldLayout, measure?: WorldMeasure): Box | undefined {
    const gap = layout.gap ?? 0;
    if (layout.mode === "grid") {
      const { width, height, columns } = layout;
      const index = this.count++;
      return measure
        ? undefined
        : {
            left: (index % columns) * (width + gap),
            top: Math.floor(index / columns) * (height + gap),
            width,
            height,
          };
    }
    if (layout.mode === "track") {
      return cue(measure)
        ? {
            left: measure.start * layout.scale,
            top: (measure.lane ?? 0) * (layout.height + gap),
            width: measure.duration * layout.scale,
            height: layout.height,
          }
        : undefined;
    }
    return run(measure) ? this.wrap(layout, measure) : undefined;
  }

  private wrap(layout: Extract<WorldLayout, { mode: "list" | "flow" }>, measure: Run) {
    const { width, height } = measure;
    const gap = layout.gap ?? 0;
    if (this.count > 0 && (layout.mode === "list" || this.left + width > layout.width)) {
      this.top += this.height + gap;
      this.left = 0;
      this.height = 0;
    }
    const box = { left: this.left, top: this.top, width, height };
    this.left += width + gap;
    this.height = Math.max(height, this.height);
    this.count++;
    return box;
  }
}

function problem(row: TableNode, message: string) {
  return diagnostic(row, "layout", { code: "invalidValue", message });
}

function placed(row: TableNode, box: Box, direction: number): TableNode {
  const extent = { x: box.width / 2, y: box.height / 2 };
  const position = { x: box.left + extent.x, y: direction * (box.top + extent.y) };
  return { ...row, props: { ...row.props, position, extent } };
}

function authoredPlacement(row: TableNode) {
  const { position, relativeTo, extent } = row.props;
  return position || relativeTo || extent;
}

function arrange(
  table: Map<string, TableNode>,
  parent: TableNode,
  direction: number,
): Diagnostic | undefined {
  const layout = parent.props.layout as WorldLayout;
  if (!valid(layout)) {
    return problem(parent, "Missing or incompatible layout dimensions");
  }
  const lines = new Lines();
  for (const id of parent.children) {
    const child = table.get(id);
    if (child?.tag !== "entity") {
      continue;
    }
    if (authoredPlacement(child)) {
      return problem(child, "The parent layout supplies position and extent");
    }
    const box = lines.place(layout, child.props.measure as WorldMeasure | undefined);
    if (!box || !Object.values(box).every(Number.isFinite)) {
      return problem(child, "Invalid child measure for " + layout.mode);
    }
    table.set(id, placed(child, box, direction));
  }
  return undefined;
}

function validateChild(row: TableNode, source: Table) {
  if (row.tag !== "entity") {
    return undefined;
  }
  if (!row.props.position || (row.props.measure && source.get(row.id)?.props.position)) {
    return problem(row, "Free placement requires a position and no child measure");
  }
  return undefined;
}

function layoutParents(table: Map<string, TableNode>, direction: number) {
  for (const row of table.values()) {
    if (row.tag !== "entity" || !row.props.layout) {
      continue;
    }
    const issue = arrange(table, row, direction);
    if (issue) {
      return issue;
    }
  }
  return undefined;
}

/** Work on a projection only. Codec edits and exports retain the authored rows. */
export function layoutTable(source: Table): Result<Table> {
  const root = source.get(ROOT_ID);
  if (root?.props.version !== "6") {
    return { ok: true, value: source, diagnostics: [] };
  }
  const table = new Map(source);
  const error = layoutParents(table, root.props.y === "down" ? 1 : -1);
  if (error) {
    return { ok: false, diagnostics: [error] };
  }
  for (const row of table.values()) {
    const issue = validateChild(row, source);
    if (issue) {
      return { ok: false, diagnostics: [issue] };
    }
  }
  return { ok: true, value: table, diagnostics: [] };
}

import type { Diagnostic, Table, TableNode } from "ml-collab-codec";
import { drawingFromRows } from "./drawing";
import { PARENTS, diagnostic, drawingsOf, isPlaced, positionOf, reference } from "./model";
import type { WorldSnapshot } from "./model";

export function checkReferences(
  table: Table,
  root: TableNode,
  space: WorldSnapshot["space"],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  function check(row: TableNode, property: string, tag: string): void {
    const id = reference(row, property);
    if (id !== undefined && table.get(id)?.tag !== tag) {
      diagnostics.push(
        diagnostic(row, property, {
          code: "danglingReference",
          message: `Expected a ${tag} with id "${id}"`,
        }),
      );
    }
  }

  check(root, "defaultCamera", "camera");
  for (const row of table.values()) {
    diagnostics.push(...checkNesting(table, row));
    checkRowReferences(row, check);
    diagnostics.push(...checkFallback(table, row), ...checkExtent(row, space));
    diagnostics.push(
      ...validatePlacement(row, {
        space,
        hasDefaultCamera: reference(root, "defaultCamera") !== undefined,
      }),
    );
  }
  return diagnostics;
}

function checkNesting(table: Table, row: TableNode): Diagnostic[] {
  const misplaced = checkParent(table, row);
  if (misplaced) {
    return [misplaced];
  }
  if (row.tag === "entity" && drawingsOf(table, row).length > 1) {
    const message = "An entity has one drawing";
    return [diagnostic(row, "drawing", { code: "invalidNesting", message })];
  }
  return row.tag === "drawing" ? checkDrawing(table, row) : [];
}

function checkParent(table: Table, row: TableNode): Diagnostic | undefined {
  const allowed = PARENTS[row.tag] ?? [];
  const parentTag = table.get(row.parentId ?? "")?.tag ?? "?";
  if (allowed.length === 0 || allowed.includes(parentTag)) {
    return undefined;
  }
  const message = `<${row.tag}> is not allowed inside <${parentTag}>`;
  return diagnostic(row, "parent", { code: "invalidNesting", message });
}

function checkDrawing(table: Table, row: TableNode): Diagnostic[] {
  try {
    drawingFromRows(table, row);
    return [];
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return [
      diagnostic(row, "content", { code: "invalidValue", message: `Invalid drawing: ${detail}` }),
    ];
  }
}

function checkRowReferences(
  row: TableNode,
  check: (row: TableNode, property: string, tag: string) => void,
): void {
  if (row.tag === "entity") {
    check(row, "resource", "resource");
    check(row, "component", "component");
    check(row, "document", "document");
  }
  if (row.tag === "camera") {
    check(row, "target", "entity");
  }
  if (row.tag === "view") {
    check(row, "camera", "camera");
  }
  if (isPlaced(row)) {
    check(row, "relativeTo", "entity");
  }
}

/** A fallback names a resource, or a drawing inside the same entity. */
function checkFallback(table: Table, row: TableNode): Diagnostic[] {
  const id = row.tag === "entity" ? reference(row, "fallback") : undefined;
  if (id === undefined) {
    return [];
  }
  const target = table.get(id);
  const own = target?.tag === "drawing" && target.parentId === row.id;
  if (target?.tag === "resource" || own) {
    return [];
  }
  const message = `Expected a resource or this entity's drawing with id "${id}"`;
  return [diagnostic(row, "fallback", { code: "danglingReference", message })];
}

function checkExtent(row: TableNode, space: WorldSnapshot["space"]): Diagnostic[] {
  const extent = row.props.extent as { z?: number } | undefined;
  if (row.tag !== "entity" || space !== "2d" || extent?.z === undefined) {
    return [];
  }
  return [
    diagnostic(row, "extent.z", { code: "invalidValue", message: "A 2D extent has only x and y" }),
  ];
}

function validatePlacement(
  row: TableNode,
  world: { space: WorldSnapshot["space"]; hasDefaultCamera: boolean },
): Diagnostic[] {
  if (row.tag === "view" && !world.hasDefaultCamera && reference(row, "camera") === undefined) {
    return [
      diagnostic(row, "camera", {
        code: "missingRequired",
        message: "Set a view camera or a world default camera",
      }),
    ];
  }
  if (isPlaced(row) && world.space === "2d" && positionOf(row).z !== undefined) {
    return [
      diagnostic(row, "position.z", {
        code: "invalidValue",
        message: "A 2D position has only x and y",
      }),
    ];
  }
  return [];
}

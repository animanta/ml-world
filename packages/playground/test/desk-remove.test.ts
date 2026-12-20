import { expect, test } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { mountsOf, openWorldSource, projectWorld, insertEntity } from "@canvas-ir/world-document";
import { removePanel } from "../src/world/desk-remove";
import { panelWriter } from "../src/world/shell-panel";
import { boards } from "../src/world/shell-formats";

function empty() {
  const result = openWorldSource('<world id="desk" space="2d" version="5.1" />');
  if (!result.ok) {
    throw new Error("Bad fixture");
  }
  return new ChangeBuilder(result.value, { replica: "host", seq: 1 });
}

function world(table: Table) {
  const result = projectWorld(table);
  if (!result.ok) {
    throw new Error("Bad world");
  }
  return result.value;
}

function add(builder: ChangeBuilder, target: string) {
  panelWriter(
    world(builder.current()),
    { provider: boards, view: boards.element, target, schemaVersion: boards.pair.schemaVersion },
    {
      position: { x: 20, y: 50 },
      rotation: { angle: 0 },
      extent: { x: 200, y: 140 },
      parameters: { width: 400, height: 280, scale: 1 },
    },
  )(builder);
}

function first(builder: ChangeBuilder) {
  const mount = [...mountsOf(world(builder.current())).values()][0];
  if (!mount) {
    throw new Error("Missing panel");
  }
  return mount;
}

test("only removing the last view drops its source reference", () => {
  const builder = empty();
  add(builder, "shared");
  add(builder, "shared");
  const mount = first(builder);
  removePanel(builder, mount);
  expect(first(builder).ref.id).toBe(mount.ref.id);
  expect(world(builder.current()).documents.size).toBe(1);
  removePanel(builder, first(builder));
  expect(world(builder.current()).documents.size).toBe(0);
});

test("removing a panel clears placements and leaves arrows loose across re-add", () => {
  const builder = empty();
  add(builder, "shared");
  const id = first(builder).entity.id;
  const key = "mount:" + JSON.stringify([id, "shared", "note"]);
  insertEntity(builder, {
    id: "arrow",
    kind: "link",
    position: { x: 5, y: 5 },
    parameters: { to: { key } },
  });
  insertEntity(
    builder,
    { id: "placed", kind: "placement", position: { x: 300, y: 5 }, parameters: { item: "note" } },
    id,
  );
  removePanel(builder, first(builder));
  expect(builder.read("placed")).toBeUndefined();
  add(builder, "shared");
  expect(first(builder).entity.id).not.toBe(id);
  expect(builder.read("arrow")?.props.parameters).toEqual({ to: { key } });
});

test("a stale confirmation cannot delete another document or nested objects", () => {
  const builder = empty();
  add(builder, "original");
  const old = first(builder);
  removePanel(builder, old);
  add(builder, "replacement");
  expect(() => {
    removePanel(builder, old);
  }).toThrow();
  const fresh = first(builder);
  insertEntity(builder, { id: "nested", kind: "note", position: { x: 5, y: 5 } }, fresh.entity.id);
  expect(() => {
    removePanel(builder, fresh);
  }).toThrow();
  expect(builder.read("nested")).toBeDefined();
  expect(first(builder).ref.target).toBe("replacement");
});

import { expect, test } from "bun:test";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import {
  applyWorldChanges,
  openWorldSource,
  placeholderOf,
  projectWorld,
  setEntityFallback,
  sizeEntity,
  worldToSource,
} from "../src/index";
import type { WorldSnapshot } from "../src/index";

const desk = `<world id="d" version="4" space="2d" units="px" y="down"><resource id="die-picture" uri="die.png" type="image/png" /><entity id="die" kind="die" position.x="10" position.y="20" extent.x="16" extent.y="16" fallback="die-picture" /><entity id="note" kind="sticker" position.x="0" position.y="0" extent.x="80" extent.y="40" /><entity id="mark" kind="marker" position.x="0" position.y="0" /></world>`;

function opened(source: string): Table {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error(result.diagnostics.map(({ message }) => message).join("; "));
  }
  return result.value;
}

function world(table: Table): WorldSnapshot {
  const result = projectWorld(table);
  if (!result.ok) {
    throw new Error(result.diagnostics.map(({ message }) => message).join("; "));
  }
  return result.value;
}

function placeholder(table: Table, id: string) {
  const snapshot = world(table);
  const entity = snapshot.entities.get(id);
  return entity && placeholderOf(snapshot, entity);
}

test("an element without its package keeps its size and shows its stored fallback", () => {
  const table = opened(desk);
  expect(world(table).entities.get("die")?.extent).toEqual({ x: 16, y: 16 });
  expect(placeholder(table, "die")).toEqual({
    type: "resource",
    resourceId: "die-picture",
    extent: { x: 16, y: 16 },
  });
  expect(placeholder(table, "note")).toEqual({
    type: "box",
    extent: { x: 80, y: 40 },
    label: "sticker",
  });
  expect(placeholder(table, "mark")).toBeUndefined();
  expect(worldToSource(table)).toContain('"extent":{"x":80,"y":40}');
});

test("size and fallback are edited and checked", () => {
  const table = opened(desk);
  const builder = new ChangeBuilder(table, { replica: "a", seq: 1 });
  sizeEntity(builder, "mark", { x: 4, y: 4 });
  setEntityFallback(builder, "note", "die-picture");
  const edited = applyWorldChanges(table, builder.changes);
  expect(placeholder(edited, "mark")).toMatchObject({ type: "box", extent: { x: 4, y: 4 } });
  expect(placeholder(edited, "note")).toMatchObject({ type: "resource" });

  expect(openWorldSource(desk.replace('fallback="die-picture"', 'fallback="none"')).ok).toBe(false);
  expect(openWorldSource(desk.replace('extent.y="16"', 'extent.y="16" extent.z="2"')).ok).toBe(
    false,
  );
  expect(openWorldSource(desk.replace('extent.x="16"', 'extent.x="-1"')).ok).toBe(false);
});

test("version 3 files open as version 4", () => {
  const table = opened(
    '<world id="o" version="3" space="2d"><entity id="a" kind="note" position.x="0" position.y="0" /></world>',
  );
  expect(worldToSource(table)).toContain('version="4"');
});

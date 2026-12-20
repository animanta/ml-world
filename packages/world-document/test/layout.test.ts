import { expect, test } from "bun:test";
import { ChangeBuilder, invertChanges } from "ml-collab-codec";
import type { Result } from "ml-collab-codec";
import {
  applyWorldChanges,
  insertEntity,
  moveEntity,
  openWorldJson,
  openWorldSource,
  projectWorld,
  worldToJson,
  worldToSource,
} from "../src/index";

const source = await Bun.file(new URL("../fixtures/layout.world", import.meta.url)).text();

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.diagnostics));
  }
  return result.value;
}

test("flow wraps measured runs and a track places simultaneous cues in separate lanes", () => {
  const table = unwrap(openWorldSource(source));
  const saved = worldToSource(table);
  const reopened = unwrap(openWorldJson(worldToJson(unwrap(openWorldSource(saved)))));
  expect(worldToSource(reopened)).toBe(saved);
  const { entities } = unwrap(projectWorld(reopened));
  expect(entities.get("second")?.position).toEqual({ x: 70, y: 8 });
  expect(entities.get("third")).toMatchObject({
    worldPosition: { x: 47, y: 62 },
    extent: { x: 27, y: 8 },
  });
  expect(entities.get("note")).toMatchObject({
    position: { x: 80, y: 6 },
    extent: { x: 40, y: 6 },
  });
  expect(entities.get("chord")).toMatchObject({
    worldPosition: { x: 80, y: 145 },
    extent: { x: 20, y: 6 },
  });
  for (const id of ["first", "second", "third", "note", "chord"]) {
    expect(reopened.get(id)?.props.position).toBeUndefined();
    expect(reopened.get(id)?.props.extent).toBeUndefined();
  }
});

test("a parent edit reflows its children without writing them and can be undone", () => {
  const table = unwrap(openWorldSource(source));
  const edit = new ChangeBuilder(table, { replica: "a", seq: 1 });
  edit.set("paragraph", ["layout", "width"], 60);
  const narrow = applyWorldChanges(table, edit.changes);
  expect(unwrap(projectWorld(narrow)).entities.get("third")?.position).toEqual({ x: 27, y: 52 });
  expect(edit.changes).toHaveLength(1);
  expect(worldToSource(applyWorldChanges(narrow, invertChanges(edit.changes)))).toEqual(
    worldToSource(table),
  );
  const move = new ChangeBuilder(narrow, { replica: "a", seq: 2 });
  moveEntity(move, "third", { x: 1, y: 2 });
  expect(() => applyWorldChanges(narrow, move.changes)).toThrow("parent layout");
});

test("a grid can contain a list in a rotated 3D frame", () => {
  const table = unwrap(
    openWorldSource(`<world id="w" version="6" space="3d">
 <entity id="grid" kind="grid" position.x="0" position.y="10" position.z="8" rotation.x="0" rotation.y="0" rotation.z="1" rotation.w="0" layout.mode="grid" layout.width="10" layout.height="20" layout.columns="1">
 <entity id="cell" kind="cell" />
 <entity id="list" kind="list" layout.mode="list" layout.gap="1">
 <entity id="one" kind="line" measure.width="4" measure.height="6" />
 </entity></entity></world>`),
  );
  const edit = new ChangeBuilder(table, { replica: "a", seq: 1 });
  insertEntity(edit, { id: "two", kind: "line", measure: { width: 8, height: 4 } }, "list");
  const { entities } = unwrap(projectWorld(applyWorldChanges(table, edit.changes)));
  expect(entities.get("list")?.position).toEqual({ x: 5, y: -30 });
  expect(entities.get("two")?.worldPosition).toEqual({ x: -9, y: 49, z: 8 });
});

test("free, managed and older placements cannot be silently mixed", () => {
  for (const broken of [
    source.replace('version="6"', 'version="5"'),
    source.replace('position.x="20" position.y="30"', ""),
    source.replace('layout.width="100"', 'layout.width="0"'),
    source.replace('measure.start="1"', 'measure.width="4"'),
    source.replace('measure.height="20"', 'relative-to="music" measure.height="20"'),
    source.replace('measure.duration="2"', 'measure.duration="-1"'),
    source.replace('measure.lane="1"', 'measure.lane="1.5"'),
    source.replace('layout.scale="40"', 'layout.scale="1e308"'),
  ]) {
    expect(openWorldSource(broken).ok).toBe(false);
  }
});

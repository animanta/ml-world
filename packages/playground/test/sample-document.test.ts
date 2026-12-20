import { expect, test } from "bun:test";
import { ChangeBuilder, ROOT_ID } from "ml-collab-codec";
import { openWorldSource, worldToSource } from "@canvas-ir/world-document";
import { openBoardLayout, saveBoardLayout } from "../src/world/board-layout";
import { NEW_WORLD } from "../src/world/room-starter";
import { startSample } from "../src/world/sample-document";
import { singleTable } from "../src/world/table-view";

function seed() {
  const opened = openWorldSource(NEW_WORLD);
  if (!opened.ok) {
    throw new Error("Bad World seed");
  }
  return new ChangeBuilder(opened.value, { replica: "samples", seq: 1 });
}

test("sample Worlds open with only their own launcher and document window", () => {
  for (const name of ["table", "points", "map", "galaxy", "book", "declaration"]) {
    const builder = seed();
    startSample(builder, name);
    const layout = openBoardLayout(worldToSource(builder.current()));
    expect(layout.inventory).toBe(true);
    expect(Object.keys(layout.icons)).toEqual([name]);
    expect(Object.keys(layout.windows)).toEqual([name]);
    expect(layout.openDemos).toEqual({ [name]: true });
    expect(layout.drawings).toEqual([]);
    expect(singleTable(builder.current())).toBe(name === "table");
    const before = builder.changes.length;
    expect(() => {
      startSample(builder, "table");
    }).toThrow("untouched");
    expect(builder.changes.length).toBe(before);
  }
});

test("a shared sort survives a board save without mistaking a mixed board for a single table", () => {
  const builder = seed();
  expect(() => {
    startSample(builder, "picture");
  }).toThrow("untouched");
  startSample(builder, "table");
  builder.set(ROOT_ID, ["parameters", "tableOrder"], "-name");
  const layout = openBoardLayout(worldToSource(builder.current()));
  layout.windows.map = { x: 1500, y: 0 };
  const source = saveBoardLayout(layout);
  expect(openBoardLayout(source).tableOrder).toBe("-name");
  const mixed = openWorldSource(source);
  expect(mixed.ok && singleTable(mixed.value)).toBe(false);
});

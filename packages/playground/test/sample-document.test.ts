import { measureView } from "../src/world/mount-placement";
import { sampleViews } from "../src/world/sample-view";
import { expect, test } from "bun:test";
import { ChangeBuilder, ROOT_ID } from "ml-collab-codec";
import { openWorldSource, worldSchema, worldToSource } from "@canvas-ir/world-document";
import { openBoardLayout, saveBoardLayout } from "../src/world/board-layout";
import { NEW_WORLD } from "../src/world/room-starter";
import { startSample } from "../src/world/sample-document";
import { singleSample } from "../src/world/sample-source";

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
    expect(singleSample(builder.current())).toBe(name);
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
  expect(mixed.ok && singleSample(mixed.value)).toBeUndefined();
});

test("an incompatible window declaration falls back to the whole board", () => {
  const builder = seed();
  startSample(builder, "map");
  builder.set("pin:window", ["declaration"], "9.0.0");
  expect(singleSample(builder.current())).toBeUndefined();
});

test("measuring read-only samples releases the subscription without loading browser content", () => {
  for (const [name, view] of sampleViews) {
    if (name === "table") {
      continue;
    }
    const builder = seed();
    startSample(builder, name);
    let listeners = 0;
    const size = measureView(
      view,
      {
        format: worldSchema.id,
        formatVersion: "6",
        writable: false,
        table: () => builder.current(),
        edit() {
          throw new Error("Read only");
        },
        subscribe() {
          listeners++;
          return () => {
            listeners--;
          };
        },
      },
      { width: 500 },
    );
    expect(size.x).toBeCloseTo(250);
    expect(size.y).toBeGreaterThan(0);
    expect(listeners).toBe(0);
  }
});

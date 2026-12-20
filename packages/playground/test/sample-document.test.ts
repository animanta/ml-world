import { changeMotion, savedMotion } from "../src/world/motion-sample";
import { readCourse, courseSource } from "../src/game-course";
import { PELICAN_COURSE } from "../src/pelican-course";
import { dropBodies } from "../src/world/sandbox-window";
import { openBoard } from "../src/world/board-layout";
import { saveFills } from "../src/world/paint-window";
import { paintedRegions, toggleFills, isFills } from "../src/world/paint-state";
import { LocalWorlds } from "@canvas-ir/world-example/mount";
import { graph } from "../src/world/graph-network";
import { arrangeGraph } from "../src/world/graph-document";
import { measureView } from "../src/world/mount-placement";
import { sampleViews } from "../src/world/sample-view";
import { expect, test } from "bun:test";
import { ChangeBuilder, ROOT_ID } from "ml-collab-codec";
import {
  STILL,
  mountPicture,
  openWorldSource,
  worldSchema,
  worldToSource,
} from "@canvas-ir/world-document";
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
  for (const name of ["paint", "table", "points", "map", "galaxy", "book", "declaration"]) {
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

function mountedGraph(access: "read" | "write") {
  const builder = seed();
  startSample(builder, "graph");
  const shelf = new LocalWorlds();
  shelf.add("source", builder.current(), access);
  const document = shelf.open("source");
  const view = sampleViews.get("graph");
  if (!view || document === "missing") {
    throw new Error("Missing graph");
  }
  let updates = 0;
  const element = view.mount({
    document,
    mode: "edit",
    parameters: { width: 480 },
    time: () => STILL,
    changed() {
      updates++;
    },
  });
  return { element, document, updates: () => updates };
}

const move = { type: "move", node: "drawing:hub-0", to: { position: { x: 20, y: -40 } } } as const;

test("graph connections survive saving and reopening native board drawings", () => {
  const builder = seed();
  startSample(builder, "graph");
  const layout = openBoardLayout(worldToSource(builder.current()));
  const opened = openWorldSource(saveBoardLayout(layout));
  if (!opened.ok) {
    throw new Error("Cannot reopen graph");
  }
  expect(singleSample(opened.value)).toBe("graph");
  const network = graph(opened.value);
  expect(network?.nodes.size).toBe(30);
  expect(network?.links).toHaveLength(30);
  expect(
    network?.links.some(
      (link) => link.from.key === "board:hub-0" && link.to?.key === "board:node-0-0",
    ),
  ).toBe(true);
  builder.set("pin:drawing", ["declaration"], "9.0.0");
  expect(singleSample(builder.current())).toBeUndefined();
});

test("mounted drags move source nodes and force layout updates the live view", () => {
  const { element, document, updates } = mountedGraph("write");
  const picture = mountPicture(element);
  expect(picture?.ops).toHaveLength(61);
  expect(element.edit({ ...move, node: "link:edge-0" }).ok).toBe(false);
  expect(element.edit(move).ok).toBe(true);
  expect(updates()).toBe(1);
  expect(graph(document.table())?.nodes.get("board:hub-0")?.box).toEqual({
    x: 540,
    y: 400,
    width: 40,
    height: 40,
  });
  const hub = () => element.nodes().find((node) => node.id === move.node)?.position;
  expect(hub()).toEqual(move.to.position);
  expect(mountPicture(element)?.ops.slice(1, 31)).not.toEqual(picture?.ops.slice(1, 31));
  expect(document.edit(arrangeGraph).ok).toBe(true);
  expect(updates()).toBe(2);
  expect(hub()).not.toEqual(move.to.position);
  element.dispose();
  document.edit(arrangeGraph);
  expect(updates()).toBe(2);
});

test("a read-only graph exposes fixed nodes and refuses direct edits", () => {
  const { element, updates } = mountedGraph("read");
  expect(element.nodes().every((node) => node.move === "fixed")).toBe(true);
  expect(element.edit(move).ok).toBe(false);
  expect(updates()).toBe(0);
  element.dispose();
});

test("landscape palette fills use interior pixels and clear all regions of a color", () => {
  const labels = [1, 1, 0, 0, 2, 2];
  const map = { labels, keys: [2, 1, 5] };
  const filled = toggleFills({ "0": true, "5": true }, map, [0, 1]);
  expect(filled).toEqual({ "1": true, "2": true, "5": true });
  expect(paintedRegions(filled, [2, 2, 1, 1, 0, 0])).toEqual(new Set([0, 1, 2]));
  expect(toggleFills(filled, map, [0, 1])).toEqual({ "5": true });
  expect(isFills({ "38400": true })).toBe(false);
  expect(isFills({ "-1": true })).toBe(false);
});

test("painting from two views merges independent fills and respects permissions", () => {
  const builder = seed();
  startSample(builder, "paint");
  const shelf = new LocalWorlds();
  shelf.add("landscape", builder.current());
  const document = shelf.open("landscape");
  if (document === "missing") {
    throw new Error("Missing painting");
  }
  const context = {
    document,
    mode: "edit",
    time: () => STILL,
    parameters: {},
    changed() {},
  } as const;
  const read = () => openBoardLayout(worldToSource(document.table())).paintFills;
  saveFills(context, { "334": true }, {});
  saveFills(context, { "200": true }, {});
  expect(read()).toEqual({ "334": true, "200": true });
  saveFills(context, {}, { "334": true });
  expect(read()).toEqual({ "200": true });
  saveFills({ ...context, mode: "present" }, {}, { "200": true });
  shelf.add("viewer", document.table(), "read");
  const viewer = shelf.open("viewer");
  if (viewer === "missing") {
    throw new Error("Missing viewer");
  }
  saveFills({ ...context, document: viewer }, {}, { "200": true });
  expect(openBoardLayout(worldToSource(viewer.table())).paintFills).toEqual({ "200": true });
  expect(read()).toEqual({ "200": true });
});

test("sandbox drops append native bodies to the source, preserving existing pieces", () => {
  const builder = seed();
  startSample(builder, "physics");
  const shelf = new LocalWorlds();
  shelf.add("physics", builder.current());
  const document = shelf.open("physics");
  if (document === "missing") {
    throw new Error("Missing sandbox");
  }
  const context = {
    document,
    mode: "edit",
    time: () => STILL,
    parameters: {},
    changed() {},
  } as const;
  const read = () => openBoard(worldToSource(document.table()));
  expect(singleSample(document.table())).toBe("physics");
  const original = read();
  expect(original.notes).toEqual([]);
  expect(original.layout.sandbox).toHaveLength(18);
  dropBodies({ ...context, mode: "present" });
  expect(read().layout.sandbox).toHaveLength(18);
  dropBodies(context);
  dropBodies(context);
  const next = read();
  expect(next.layout.sandbox).toHaveLength(30);
  for (const piece of original.layout.sandbox ?? []) {
    expect(next.layout.sandbox).toContainEqual(piece);
  }
  expect(openBoardLayout(saveBoardLayout(next.layout)).sandbox).toHaveLength(30);
  builder.set("pin:body", ["declaration"], "9.0.0");
  expect(singleSample(builder.current())).toBeUndefined();
  expect(openBoardLayout(worldToSource(builder.current())).sandbox).toBeUndefined();
});

test("a Goldberg sample is a standalone 3D World and retains its dedicated mount", () => {
  const builder = seed();
  startSample(builder, "machine");
  const reopened = openWorldSource(worldToSource(builder.current()));
  if (!reopened.ok) {
    throw new Error("Machine missing");
  }
  expect(singleSample(reopened.value)).toBe("machine");
  expect(sampleViews.get("machine")?.declaration.name).toBe("canvas-ir.machine-view");
  expect(builder.read("domino3/body")).toBeDefined();
  expect(builder.read("target")).toBeDefined();
});

test("Pelican Ride shares a native course, including checkpoint and body data", () => {
  const builder = seed();
  startSample(builder, "ride");
  expect(readCourse(worldToSource(builder.current()))).toEqual(PELICAN_COURSE);
  expect(singleSample(builder.current())).toBe("ride");
  expect(sampleViews.get("ride")?.declaration.name).toBe("canvas-ir.ride-view");
  builder.set("pin:fish", ["declaration"], "9.0.0");
  expect(singleSample(builder.current())).toBeUndefined();
});

test("incomplete or unbounded courses never start a simulation", () => {
  for (const change of [{ checkpoints: [] }, { end: 1e20 }, { lakes: [{ from: 30, to: 5 }] }]) {
    const file = openWorldSource(courseSource({ ...PELICAN_COURSE, ...change }));
    expect(file.ok && singleSample(file.value)).toBeUndefined();
  }
});

test("a motion study stores the pinned take and rate, and declines incompatible motion", () => {
  const builder = seed();
  startSample(builder, "motion");
  expect(singleSample(builder.current())).toBe("motion");
  expect(savedMotion(builder.current())).toMatchObject({ name: "Wave", rate: 1 });
  changeMotion(builder, "Speed");
  changeMotion(builder, "Next take");
  const file = openWorldSource(worldToSource(builder.current()));
  expect(file.ok && savedMotion(file.value)).toMatchObject({ name: "Squat", rate: 0.5 });
  expect(sampleViews.get("motion")?.declaration.name).toBe("canvas-ir.motion-view");
  builder.set("cast/Lead/play", ["declaration"], "9.0.0");
  expect(singleSample(builder.current())).toBeUndefined();
  const before = builder.changes.length;
  changeMotion(builder, "Speed");
  expect(builder.changes.length).toBe(before);
});

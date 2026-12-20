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

import { expect, test } from "bun:test";
import { Scene } from "canvas-ir";
import { openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { openBoardLayout, saveBoardLayout } from "../src/world/board-layout";
import { measureBoard } from "../src/world/board-frames";

const fixture = await Bun.file(new URL("../fixtures/board-profile.world", import.meta.url)).text();

function snapshot(source: string) {
  const table = openWorldSource(source);
  if (!table.ok) {
    throw new Error("Table did not open");
  }
  const projection = projectWorld(table.value);
  if (!projection.ok) {
    throw new Error("Invalid World");
  }
  return projection.value;
}

test("desk dimensions and drawing fallbacks survive a second save without moving content", () => {
  const layout = openBoardLayout(fixture);
  const bounds = { x: 50, y: 10, width: 100, height: 80 };
  measureBoard(
    layout,
    () => bounds,
    () => null,
  );
  const saved = saveBoardLayout(layout);
  const world = snapshot(saved);
  expect(world.entities.get("content:Badge")).toMatchObject({
    position: { x: 690, y: 120 },
    extent: { x: 50, y: 40 },
  });
  expect(world.entities.get("drawing:note")).toMatchObject({
    position: { x: 100, y: 50 },
    extent: { x: 50, y: 40 },
    fallbackId: "drawing:note/ir",
  });
  const opened = openBoardLayout(saved);
  expect(opened.content).toEqual(layout.content);
  const shapes = (instance: typeof layout) =>
    (instance.drawings ?? []).map((doc) => new Scene(doc).bounds(doc.groups?.[0]?.id ?? ""));
  expect(shapes(opened)).toEqual(shapes(layout));
  expect(saveBoardLayout(opened)).toBe(saved);
});

test("unknown native elements keep their labelled space and resource on a board save", () => {
  const layout = openBoardLayout(
    '<world id="desk" version="4" space="2d"><resource id="pic" uri="art.png"/><entity id="thing" kind="alien" position.x="7" position.y="8" extent.x="9" extent.y="10" fallback="pic"/></world>',
  );
  const saved = saveBoardLayout(layout);
  expect(snapshot(saved).entities.get("thing")?.fallbackId).toBe("pic");
  expect(openBoardLayout(saved).preserved?.placeholders?.[0]?.entity.extent).toEqual({
    x: 9,
    y: 10,
  });
});

test("a missing drawing package retains its local picture without enabling edits", () => {
  const layout = openBoardLayout(fixture);
  measureBoard(
    layout,
    () => ({ x: 0, y: 0, width: 80, height: 60 }),
    () => null,
  );
  const saved = saveBoardLayout(layout).replace("canvas-ir.board.drawing", "example.missing");
  const missing = openBoardLayout(saved);
  const note = missing.preserved?.placeholders?.find((item) => item.entity.id === "drawing:note");
  expect(note?.drawing?.ops.length).toBeGreaterThan(0);
  expect(missing.drawings?.some((doc) => doc.groups?.[0]?.id === "note")).toBe(false);
  const preserved = snapshot(saveBoardLayout(missing));
  expect(preserved.entities.get("drawing:note")?.fallbackId).toBe("drawing:note/ir");
});

test("an unopened window keeps its point, then holds the last measured size when closed", () => {
  const layout = openBoardLayout(fixture);
  layout.windows.paint = { x: 10, y: 30 };
  measureBoard(
    layout,
    () => null,
    () => null,
  );
  expect(layout.frames?.["windows:paint"]?.extent).toEqual({ x: 0, y: 0 });
  measureBoard(
    layout,
    (key) => (key === "window:paint" ? { x: 10, y: 30, width: 600, height: 400 } : null),
    () => null,
  );
  measureBoard(
    layout,
    () => null,
    () => null,
  );
  const source = saveBoardLayout(layout);
  expect(snapshot(source).entities.get("windows:paint")?.extent).toEqual({ x: 300, y: 200 });
  expect(openBoardLayout(source).windows.paint).toEqual({ x: 10, y: 30 });
});

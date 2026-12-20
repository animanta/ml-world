import { expect, test } from "bun:test";
import { RecordingContext, Scene } from "canvas-ir";
import { mountPicture, openWorldSource, STILL, worldToSource } from "@canvas-ir/world-document";
import { LocalWorlds, worldMountElement } from "@canvas-ir/world-example/mount";
import { emptyLayout, openBoardLayout, saveBoardLayout } from "../src/world/board-layout";
import { measureBoard } from "../src/world/board-frames";

const id = "drawing:face";

function source(erase = false) {
  const ctx = new RecordingContext();
  ctx.beginGroup({ id: "face", meta: { owner: "world.stickers", piece: "sticker", value: 0 } });
  ctx.fillStyle = "#ffcf48";
  ctx.beginPath();
  ctx.arc(120, 80, 38, 0, 2 * Math.PI);
  ctx.fill();
  if (erase) {
    ctx.clearRect(0, 0, 200, 200);
  }
  ctx.endGroup();
  const layout = emptyLayout();
  layout.drawings = [ctx.getDocument()];
  measureBoard(
    layout,
    () => ({ x: 82, y: 42, width: 76, height: 76 }),
    () => null,
  );
  return saveBoardLayout(layout);
}

function open(text: string, access: "read" | "write" = "write") {
  const saved = openWorldSource(text);
  if (!saved.ok) {
    throw new Error("Bad source");
  }
  const shelf = new LocalWorlds();
  shelf.add("child", saved.value, access);
  const document = shelf.open("child");
  if (document === "missing") {
    throw new Error("Missing source");
  }
  const view = worldMountElement.mount({
    document,
    mode: "edit",
    changed() {},
    time: () => STILL,
    parameters: { width: 640, height: 400, scale: 0.5, x: 100, y: 40 },
  });
  return { view, document };
}

test("mounted vectors follow their own frame, scale and host placement without leaking IDs", () => {
  const { view } = open(source());
  expect(view.nodes()[0]).toMatchObject({
    id,
    position: { x: 10, y: -20 },
    extent: { x: 19, y: 19 },
    move: "free",
  });
  const picture = mountPicture(
    view,
    new Map([[id, { entityId: "panel~face", item: id, position: { x: -240, y: 60 } }]]),
  );
  if (!picture) {
    throw new Error("Missing mounted drawing");
  }
  expect(picture.ops).toHaveLength(1);
  expect(picture.ops[0]).toMatchObject({ kind: "fill", paint: "#ffcf48" });
  expect(picture.ops[0]?.clip).toHaveLength(1);
  expect(picture.groups ?? []).toHaveLength(0);
  const scene = new Scene(picture);
  expect(scene.hitTest({ x: -240, y: -60 })).toHaveLength(1);
  expect(scene.hitTest({ x: -220, y: -60 })).toHaveLength(0);
  view.dispose();
});

test("moving the mounted sticker updates the source center and retains its tool", () => {
  const { view, document } = open(source());
  expect(view.edit({ type: "move", node: id, to: { position: { x: 25, y: -30 } } }).ok).toBe(true);
  const moved = openBoardLayout(worldToSource(document.table())).drawings?.[0];
  if (!moved) {
    throw new Error("Drawing lost");
  }
  expect(new Scene(moved).bounds("face", "geometry")).toMatchObject({
    x: 112,
    y: 62,
    width: 76,
    height: 76,
  });
  expect(moved.groups?.[0]?.meta?.owner).toBe("world.stickers");
  view.dispose();
});

test("unavailable pins and read-only sources retain artwork and refuse moves", () => {
  const text = source();
  for (const { view } of [
    open(text, "read"),
    open(text.replace("canvas-ir.board.drawing", "missing.drawing")),
  ]) {
    expect(view.nodes()[0]?.move).toBe("fixed");
    expect(mountPicture(view)?.ops[0]).toMatchObject({ paint: "#ffcf48" });
    expect(view.edit({ type: "move", node: id, to: { position: { x: 0, y: 0 } } }).ok).toBe(false);
    view.dispose();
  }
});

test("a drawing with a clear operation falls back to a card without erasing the host", () => {
  const { view } = open(source(true));
  expect(mountPicture(view)?.ops.map((op) => op.kind)).toEqual(["fill", "stroke"]);
  view.dispose();
});

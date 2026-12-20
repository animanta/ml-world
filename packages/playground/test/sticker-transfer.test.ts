import { expect, test } from "bun:test";
import { RecordingContext, Scene } from "canvas-ir";
import { ChangeBuilder, ROOT_ID } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import {
  applyWorldChanges,
  openWorldSource,
  worldToSource,
  worldToJson,
  pinComponent,
  insertEntity,
  worldSchema,
} from "@canvas-ir/world-document";
import { worldMountElement } from "@canvas-ir/world-example/mount";
import { emptyLayout, saveBoardLayout, openBoardLayout } from "../src/world/board-layout";
import { measureBoard } from "../src/world/board-frames";
import { mountedKey } from "../src/world/desk-links";
import { prepareStickerMove } from "../src/world/sticker-transfer";

const sticker = "drawing:face";

const key = mountedKey("panel", "inner", sticker);

function face() {
  const ctx = new RecordingContext();
  ctx.beginGroup({ id: "face", meta: { owner: "world.stickers", piece: "sticker", value: 2 } });
  ctx.fillStyle = "#ff9eae";
  ctx.fillRect(30, 60, 80, 80);
  ctx.endGroup();
  return ctx.getDocument();
}

function arrow(end: string) {
  const ctx = new RecordingContext();
  ctx.beginGroup({
    id: "arrow",
    meta: {
      connector: {
        kind: "arrow",
        from: { x: 0, y: 0 },
        to: { key: end, x: 70, y: 100 },
        seed: 4,
        bend: 0,
        color: "#000",
      },
    },
  });
  ctx.fillRect(0, 0, 70, 2);
  ctx.endGroup();
  return ctx.getDocument();
}

function desk(child: boolean, conflict = false) {
  const layout = emptyLayout();
  layout.drawings = child ? [face()] : [arrow(key)];
  if (conflict) {
    layout.drawings.push(child ? arrow("board:face") : face());
  }
  measureBoard(
    layout,
    () => ({ x: 30, y: 60, width: 80, height: 80 }),
    () => null,
  );
  const file = openWorldSource(saveBoardLayout(layout));
  if (!file.ok) {
    throw new Error("Invalid fixture");
  }
  return file.value;
}

function mount(table: Table) {
  const builder = new ChangeBuilder(table, { replica: "setup", seq: 1 });
  pinComponent(builder, "pin:mount", worldMountElement.declaration);
  builder.insertNode(ROOT_ID, 0, {
    tag: "document",
    id: "ref",
    props: { format: worldSchema.id, target: "inner" },
  });
  insertEntity(builder, {
    id: "panel",
    kind: "board",
    document: "ref",
    component: "pin:mount",
    position: { x: 300, y: 400 },
    rotation: { angle: Math.PI / 2 },
    extent: { x: 200, y: 150 },
    parameters: { width: 400, height: 300, scale: 0.5, deskScale: 2, x: 70, y: 100 },
  });
  insertEntity(
    builder,
    { id: "held", kind: "placement", position: { x: 120, y: 0 }, parameters: { item: sticker } },
    "panel",
  );
  return builder.current();
}

function snapshot(target: string, table: Table) {
  return {
    target,
    epoch: "first",
    revision: 1,
    writable: true,
    table,
    author: { replica: target, seq: 2 },
  };
}

function setup() {
  return { host: snapshot("outer", mount(desk(false))), child: snapshot("inner", desk(true)) };
}

const out = { panel: "panel", sticker, destination: "host", point: { x: 650, y: 300 } } as const;

const back = { ...out, destination: "child", point: { x: 280, y: 430 } } as const;

type Plan = ReturnType<ReturnType<typeof prepareStickerMove>>;

function apply(original: Table, part: Plan["host"]) {
  const moved = applyWorldChanges(original, part.changes);
  expect(worldToJson(applyWorldChanges(moved, part.inverse))).toEqual(worldToJson(original));
  return moved;
}

function checkFace(table: Table, x: number, y: number) {
  const layout = openBoardLayout(worldToSource(table));
  const drawing = layout.drawings?.find((doc) => doc.groups?.[0]?.id === "face");
  if (!drawing) {
    throw new Error("Lost sticker");
  }
  expect(drawing.groups?.[0]?.meta?.value).toBe(2);
  expect(new Scene(drawing).bounds("face", "geometry")).toMatchObject({
    x: x - 40,
    y: y - 40,
    width: 80,
    height: 80,
  });
}

test("a paired draft moves ownership, redirects the arrow, clears placement and reverses both sides", () => {
  const pair = setup();
  const plan = prepareStickerMove(pair, out)(pair);
  expect(pair.child.table.has(sticker)).toBe(true);
  expect(pair.host.table.has(sticker)).toBe(false);
  const host = apply(pair.host.table, plan.host);
  const child = apply(pair.child.table, plan.child);
  expect(child.has(sticker)).toBe(false);
  expect(host.has("held")).toBe(false);
  expect(host.get("link:arrow")?.props.parameters).toMatchObject({
    to: { target: "face", x: 70, y: 100 },
  });
  checkFace(host, 650, 300);
  const next = { host: snapshot("outer", host), child: snapshot("inner", child) };
  const returned = prepareStickerMove(next, back)(next);
  const inner = apply(child, returned.child);
  const outer = apply(host, returned.host);
  expect(outer.has(sticker)).toBe(false);
  expect(outer.get("link:arrow")?.props.parameters).toMatchObject({ to: { key } });
  checkFace(inner, 100, 120);
});

test("a stale, revoked or replaced participant cannot use the prepared pair", () => {
  const pair = setup();
  const finish = prepareStickerMove(pair, out);
  for (const change of [
    { writable: false },
    { revision: 2 },
    { epoch: "next" },
    { author: { replica: "inner", seq: 3 } },
    { target: "other" },
    { table: desk(true) },
  ]) {
    expect(() => finish({ ...pair, child: { ...pair.child, ...change } })).toThrow("changed");
    expect(() => finish({ ...pair, host: { ...pair.host, ...change } })).toThrow("changed");
  }
});

test("conflicts refuse the pair without deleting the source", () => {
  const pair = setup();
  const incompatible = new ChangeBuilder(pair.host.table, pair.host.author);
  incompatible.insertNode(ROOT_ID, 0, {
    id: "pin:drawing",
    tag: "component",
    props: { name: "canvas-ir.board.drawing", declaration: "2.0.0" },
  });
  for (const host of [
    { writable: false },
    { table: mount(desk(false, true)) },
    { table: incompatible.current() },
  ]) {
    expect(() => prepareStickerMove({ ...pair, host: { ...pair.host, ...host } }, out)).toThrow();
  }
  expect(() =>
    prepareStickerMove({ ...pair, child: snapshot("inner", desk(true, true)) }, out),
  ).toThrow("arrow");
  expect(() => prepareStickerMove(pair, { ...out, point: back.point })).toThrow("destination");
  expect(pair.child.table.has(sticker)).toBe(true);
  expect(pair.host.table.has("held")).toBe(true);
});

test("sibling views release their placements and follow the sticker into the host", () => {
  const pair = setup();
  const add = new ChangeBuilder(pair.host.table, { replica: "setup", seq: 2 });
  insertEntity(add, {
    id: "second",
    kind: "board",
    document: "ref",
    component: "pin:mount",
    position: { x: 30, y: 40 },
    parameters: { width: 400, height: 300 },
  });
  insertEntity(
    add,
    {
      id: "also-held",
      kind: "placement",
      position: { x: 200, y: 0 },
      parameters: { item: sticker },
    },
    "second",
  );
  add.set("link:arrow", ["parameters", "from", "key"], mountedKey("second", "inner", sticker));
  const both = { ...pair, host: snapshot("outer", add.current()) };
  const plan = prepareStickerMove(both, out)(both);
  const result = apply(both.host.table, plan.host);
  expect(result.has("also-held")).toBe(false);
  expect(result.has("held")).toBe(false);
  expect(result.get("link:arrow")?.props.parameters).toMatchObject({
    from: { target: "face" },
    to: { target: "face" },
  });
});

test("a loose local arrow cannot claim the incoming sticker", () => {
  const pair = setup();
  const edit = new ChangeBuilder(pair.host.table, { replica: "setup", seq: 2 });
  edit.set("link:arrow", ["parameters", "from", "target"], "face");
  const host = snapshot("outer", edit.current());
  expect(() => prepareStickerMove({ ...pair, host }, out)).toThrow("arrow");
  expect(() => prepareStickerMove(pair, { ...out, point: { x: Infinity, y: 0 } })).toThrow(
    "finite",
  );
});

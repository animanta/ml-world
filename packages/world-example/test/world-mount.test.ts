import { expect, test } from "bun:test";
import {
  ElementRegistry,
  mountsOf,
  mountClip,
  moveItem,
  openWorldSource,
  placedNodes,
  projectWorld,
  applyWorldChanges,
  STILL,
} from "@canvas-ir/world-document";
import type {
  ElementNode,
  ElementTime,
  LiveChange,
  Mount,
  MountResult,
  MountedElement,
} from "@canvas-ir/world-document";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { fitWorldMount, LocalWorlds, worldMountElement } from "../src/world-mount";

// A board on a table: 400 by 300 pixels shown at 1 mm a pixel, with two cards.
const board = `<world id="board" version="3" space="2d" units="px" y="down"><entity id="note" kind="note"><script type="application/json">{"position":{"x":-100,"y":-50},"parameters":{"width":80,"height":60}}</script></entity><entity id="chart" kind="chart"><script type="application/json">{"position":{"x":100,"y":50}}</script></entity></world>`;

function roomWith(pin: string, format = "canvas-ir.world"): string {
  return `<world id="room" version="3" space="3d" units="m" y="up">${pin}<document id="ref" format="${format}" target="board" /><entity id="table-board" kind="board" component="pin:mount" document="ref"><script type="application/json">{"position":{"x":0,"y":0.8,"z":0},"parameters":{"scale":0.001,"width":400,"height":300}}</script></entity><entity id="lid" kind="board" component="pin:mount" document="ref"><script type="application/json">{"position":{"x":2,"y":1,"z":0},"parameters":{"scale":0.001,"width":400,"height":300}}</script></entity></world>`;
}

const pin = (declaration: string) =>
  `<component id="pin:mount" name="canvas-ir.world-mount" declaration="${declaration}" implementation="1.0.0" />`;

function opened(source: string): Table {
  const result = openWorldSource(source);
  if (!result.ok) {
    throw new Error(result.diagnostics.map(({ message }) => message).join("; "));
  }
  return result.value;
}

function mountsIn(table: Table): Map<string, Mount> {
  const world = projectWorld(table);
  if (!world.ok) {
    throw new Error("Expected a World");
  }
  return mountsOf(world.value);
}

function setup(room = roomWith(pin("1.0.0")), access: "read" | "write" = "write") {
  const registry = new ElementRegistry();
  registry.install(worldMountElement);
  const worlds = new LocalWorlds();
  worlds.add("board", opened(board), access);
  let changes = 0;
  const host = { mode: "edit" as const, changed: () => (changes += 1) };
  const table = opened(room);
  const result = (id: string): MountResult => {
    const mount = mountsIn(table).get(id);
    if (!mount) {
      throw new Error(`Expected mount ${id}`);
    }
    return registry.mount(mount, worlds, host);
  };
  return { table, worlds, result, changes: () => changes };
}

function mounted(result: MountResult): MountedElement {
  if (result.state !== "mounted") {
    throw new Error(result.reason);
  }
  return result.element;
}

function nodeOf(element: MountedElement, id: string): ElementNode {
  const node = element.nodes().find((item) => item.id === id);
  if (!node) {
    throw new Error(`Expected ${id}`);
  }
  return node;
}

test("a mounted board shows its cards at the mount's scale, y up, in a space of the size it saved", () => {
  const element = mounted(setup().result("table-board"));
  expect(element.space()).toEqual({ x: 0.2, y: 0.15, z: 0 });
  expect(nodeOf(element, "note")).toMatchObject({
    position: { x: -0.1, y: 0.05, z: 0 },
    extent: { x: 0.04, y: 0.03, z: 0 },
    move: "free",
  });
  expect(nodeOf(element, "chart").extent).toEqual({ x: 0.02, y: 0.02, z: 0 });
});

test("dragging a card inside the board saves it in the board, and every mount of it sees the move", () => {
  const { table, worlds, result, changes } = setup();
  const first = mounted(result("table-board"));
  const second = mounted(result("lid"));
  const mount = mountsIn(table).get("table-board");
  if (!mount) {
    throw new Error("Expected the mount");
  }
  const builder = new ChangeBuilder(table, { replica: "a", seq: 1 });
  const to = { position: { x: 0.05, y: -0.1, z: 0 } };
  expect(moveItem(builder, { mount, element: first }, { node: nodeOf(first, "note"), to })).toEqual(
    {
      ok: true,
    },
  );
  expect(builder.changes).toHaveLength(0);
  const opened = worlds.open("board");
  const saved = typeof opened === "string" ? undefined : projectWorld(opened.table());
  expect(saved?.ok && saved.value.entities.get("note")?.position).toEqual({ x: 50, y: 100 });
  expect(nodeOf(second, "note").position).toEqual({ x: 0.05, y: -0.1, z: 0 });
  expect(changes()).toBe(2);
});

test("a card carried off the board stays the board's, placed by the room", () => {
  const { table, worlds, result } = setup();
  const element = mounted(result("table-board"));
  const mount = mountsIn(table).get("table-board");
  if (!mount) {
    throw new Error("Expected the mount");
  }
  const builder = new ChangeBuilder(table, { replica: "a", seq: 1 });
  const to = { position: { x: 0.6, y: -0.8, z: 0.3 } };
  moveItem(builder, { mount, element }, { node: nodeOf(element, "chart"), to });
  const room = mountsIn(applyWorldChanges(table, builder.changes)).get("table-board");
  expect(room && placedNodes(element.nodes(), room.placements)[1]?.position).toEqual(to.position);
  const opened = worlds.open("board");
  const saved = typeof opened === "string" ? undefined : projectWorld(opened.table());
  expect(saved?.ok && saved.value.entities.get("chart")?.position).toEqual({ x: 100, y: 50 });
});

test("a board the viewer may only read shows its cards and refuses moves", () => {
  const element = mounted(setup(roomWith(pin("1.0.0")), "read").result("table-board"));
  const outcome = element.edit({ type: "move", node: "note", to: { position: { x: 0, y: 0 } } });
  expect(outcome.ok).toBe(false);
  expect(element.nodes()).toHaveLength(2);
});

test("a mount stays read-only, with a reason, when its element, version, format or document is not there", () => {
  const states = [
    setup(roomWith(pin("2.0.0"))).result("table-board").state,
    setup(roomWith(pin("1.0.0"), "example.score")).result("table-board").state,
    setup(roomWith(pin("1.0.0").replace("world-mount", "other"))).result("table-board").state,
  ];
  expect(states).toEqual(["incompatible", "unsupported", "missing"]);
  const { result, worlds } = setup();
  worlds.add("elsewhere", opened(board));
  expect(result("table-board").state).toBe("mounted");
  const none = new LocalWorlds();
  const registry = new ElementRegistry();
  registry.install(worldMountElement);
  const mount = mountsIn(opened(roomWith(pin("1.0.0")))).get("lid");
  expect(
    mount && registry.mount(mount, none, { mode: "render", changed: () => undefined }),
  ).toEqual({
    state: "missing",
    reason: "board is missing",
  });
});

function cards(element: MountedElement, time: ElementTime): Map<string, unknown> {
  const picture = element.draw?.(time);
  return new Map(picture?.nodes ?? []);
}

test("a mounted board draws each card as Canvas IR at its node, the same at any time", () => {
  const element = mounted(setup().result("table-board"));
  const still = cards(element, STILL);
  expect([...still.keys()].sort()).toEqual(["chart", "note"]);
  expect(still.get("note")).toMatchObject({ version: 1 });
  expect(cards(element, { seconds: 3, rate: 1, playing: true })).toEqual(still);
});

test("an element reads the host's playback through its context, and sees STILL on a host without one", () => {
  const registry = new ElementRegistry();
  const seen: ElementTime[] = [];
  registry.install({
    ...worldMountElement,
    mount: (context) => {
      seen.push(context.time());
      return worldMountElement.mount(context);
    },
  });
  const worlds = new LocalWorlds();
  worlds.add("board", opened(board));
  const mount = mountsIn(opened(roomWith(pin("1.0.0")))).get("table-board");
  if (!mount) {
    throw new Error("Expected the mount");
  }
  const playing = { seconds: 12.5, rate: 2, playing: true };
  registry.mount(mount, worlds, { mode: "render", time: () => playing, changed: () => undefined });
  registry.mount(mount, worlds, { mode: "edit", changed: () => undefined });
  expect(seen).toEqual([playing, STILL]);
});

test("a live document says a change was made here", () => {
  const worlds = new LocalWorlds();
  worlds.add("board", opened(board));
  const document = worlds.open("board");
  if (typeof document === "string") {
    throw new Error("Expected the board");
  }
  const heard: LiveChange[] = [];
  document.subscribe((change) => heard.push(change));
  document.edit(() => undefined);
  expect(heard).toEqual([{ from: "here" }]);
});

test("fitWorldMount centres a board's items on the mount and sizes unsized items to it", () => {
  const board = projectWorld(
    opened(`<world id="b" version="3" space="2d" units="px" y="down">
  <entity id="left" kind="note"><script type="application/json">{"position":{"x":1000,"y":200}}</script></entity>
  <entity id="right" kind="note"><script type="application/json">{"position":{"x":3000,"y":1200}}</script></entity>
</world>`),
  );
  if (!board.ok) {
    throw new Error("board does not project");
  }
  const fitted = fitWorldMount(board.value, 1.6);
  expect(fitted.x).toBe(2000);
  expect(fitted.y).toBe(700);
  expect(fitted.width).toBe(2400);
  expect(fitted.scale).toBeCloseTo(1.6 / 2400);
});

test("a timeline clip keeps its chosen board snapshot and refuses inaccessible sources", () => {
  const { table, worlds } = setup();
  const mount = mountsIn(table).get("table-board");
  if (!mount) {
    throw new Error("Missing board");
  }
  const registry = new ElementRegistry();
  registry.install(worldMountElement);
  const range = { fps: 24, count: 3, start: 2 };
  const host = { registry, source: worlds, group: "shot" };
  const clip = mountClip(mount, host, range);
  expect(clip.duration).toBe(3 / 24);
  expect(clip.frame(0).ops.length).toBeGreaterThan(0);
  expect(clip.frame(0.03)).toBe(clip.frame(0));
  worlds.add("board", opened('<world id="board" version="3" space="2d" />'));
  expect(mountClip(mount, host, range).frame(0).ops).toHaveLength(0);
  expect(clip.frame(2 / 24).ops.length).toBeGreaterThan(0);
  expect(() => mountClip(mount, { ...host, source: { open: () => "forbidden" } }, range)).toThrow(
    "forbidden",
  );
  expect(() => mountClip(mount, host, { fps: 0, count: 2 })).toThrow(RangeError);
});

test("a mounted World fits the footprint of a turned entity with no package installed", () => {
  const board = projectWorld(
    opened(
      '<world id="desk" version="5" space="2d"><entity id="card" kind="card" position.x="20" position.y="30" rotation.angle="1.5707963267948966" extent.x="125" extent.y="50"/></world>',
    ),
  );
  if (!board.ok) {
    throw new Error("Invalid desk");
  }
  const fit = fitWorldMount(board.value, 600);
  expect(fit.x).toBeCloseTo(20);
  expect(fit.y).toBeCloseTo(30);
  expect(fit.height).toBeCloseTo(300);
  expect(fit.width).toBeCloseTo(150);
});

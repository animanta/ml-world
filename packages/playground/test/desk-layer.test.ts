import { mountedWindows } from "../src/world/desk-tablets";
import { expect, test } from "bun:test";
import { EventRouter, Scene, RecordingContext } from "canvas-ir";
import type { Board } from "@canvas-ir/toolkit";
import { mountsOf, openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { DeskLayer } from "../src/world/desk-layer";

function placeholder() {
  const parsed = openWorldSource(`<world id="desk" version="5.1" space="2d">
 <component id="pin" name="example.dial" declaration="1.0.0"/>
 <document id="ref" target="shared" format="example.gauge" format-version="1"/>
 <entity id="left" kind="gauge" position.x="100" position.y="100" component="pin" document="ref"/>
 </world>`);
  if (!parsed.ok) {
    throw new Error("Bad source");
  }
  const projected = projectWorld(parsed.value);
  const mount = projected.ok && mountsOf(projected.value).get("left");
  if (!mount) {
    throw new Error("Missing mount");
  }
  const entity = {
    ...mount.entity,
    extent: { x: 90, y: 30 },
    worldRotation: { angle: Math.PI / 2 },
  };
  return { mount: { ...mount, entity }, problem: "Unavailable" };
}

function gestures(hooks: Board["hooks"]) {
  const router = new EventRouter(new Scene(new RecordingContext().getDocument()));
  let grab: ReturnType<NonNullable<typeof hooks.grab>>;
  router.on("*", "click", (event) => {
    hooks.overlayClick?.(event);
  });
  router.on("*", "dragstart", (event) => {
    grab = hooks.grab?.(event) ?? null;
  });
  router.on("*", "drag", (event) => {
    grab?.drag(event.point);
  });
  router.on("*", "dragend", (event) => {
    grab?.end(event.cancelled);
  });
  return router;
}

function boardFor(hooks: Board["hooks"]) {
  const scene = new Scene(new RecordingContext().getDocument());
  return {
    hooks,
    render: () => {},
    scene,
    router: new EventRouter(scene),
    connectors: { ids: () => new Map<string, string>().keys() },
    documentOf: () => scene.document,
  };
}

test("a turned placeholder selects inside its saved bounds and drops only on release", () => {
  const hooks: Board["hooks"] = {};
  const log: string[] = [];
  const layer = interactive(hooks, log);
  layer.editable = true;
  layer.show([placeholder()]);
  const router = gestures(hooks);
  const outside = { x: 165, y: 100 };
  const inside = { x: 100, y: 165 };
  router.pointerDown(outside);
  router.pointerUp(outside);
  expect(log).toEqual([]);
  router.pointerDown(inside);
  router.pointerUp(inside);
  expect(log).toEqual(["left"]);
  const end = { x: 125, y: 180 };
  router.pointerDown(inside);
  router.pointerMove(end);
  router.pointerCancel();
  router.pointerUp(end);
  expect(log).toEqual(["left"]);
  router.pointerDown(inside);
  router.pointerMove(end);
  router.pointerUp(end);
  expect(log).toEqual(["left", "left,125,115"]);
});

function interactive(hooks: Board["hooks"], log: string[]) {
  return new DeskLayer(boardFor(hooks), {
    choose(id) {
      log.push(id);
    },
    selected: () => undefined,
    move(entity, point) {
      log.push([entity.id, point.x, point.y].join(","));
    },
    drop() {
      throw new Error("No source access");
    },
  });
}

function view(id: string, x: number) {
  const { mount } = placeholder();
  const entity = { ...mount.entity, id, worldPosition: { x, y: 100 } };
  const element = {
    space: () => ({ x: 90, y: 30 }),
    nodes: () => [
      { id: "note:1", position: { x: 20, y: 10 }, extent: { x: 10, y: 5 }, move: "fixed" as const },
    ],
    edit: () => ({ ok: false as const, reason: "Read-only" }),
    dispose: () => {},
  };
  return { mount: { ...mount, entity }, element };
}

test("arrows pick turned cards independently and never bind to hidden or replaced sources", () => {
  const hooks: Board["hooks"] = {
    keyAt: () => "board:behind",
    boxOf: () => ({ x: 1, y: 1, width: 2, height: 2 }),
  };
  const layer = interactive(hooks, []);
  const first = view("first", 100);
  const other = view("other", 300);
  layer.show([first, other]);
  if (!hooks.keyAt || !hooks.boxOf) {
    throw new Error("Missing hooks");
  }
  const key = hooks.keyAt({ x: 110, y: 120 });
  if (!key) {
    throw new Error("Missing endpoint");
  }
  expect(key).toStartWith("mount:");
  expect(hooks.keyAt({ x: 310, y: 120 })).not.toBe(key);
  expect(hooks.keyAt({ x: 100, y: 70 })).toBeNull();
  expect(hooks.keyAt({ x: 200, y: 200 })).toBe("board:behind");
  const box = hooks.boxOf(key);
  if (!box) {
    throw new Error("Missing bounds");
  }
  expect(box.x).toBeCloseTo(105);
  expect(box.y).toBeCloseTo(110);
  expect(box.width).toBeCloseTo(10);
  expect(box.height).toBeCloseTo(20);
  layer.show([{ mount: first.mount, problem: "Forbidden" }, other]);
  expect(hooks.boxOf(key)).toBeNull();
  expect(hooks.keyAt({ x: 110, y: 120 })).toBeNull();
  const replacement = { ...first.mount, ref: { ...first.mount.ref, target: "different" } };
  layer.show([{ ...first, mount: replacement }]);
  expect(hooks.boxOf(key)).toBeNull();
  layer.show([view("first", 150)]);
  expect(hooks.boxOf(key)?.x).toBeCloseTo(155);
});

function wordLayer(hooks: Board["hooks"], offers: string[]) {
  const layer = new DeskLayer(boardFor(hooks), {
    choose() {},
    selected: () => undefined,
    move() {
      throw new Error("Moved reader");
    },
    drop() {
      throw new Error("Moved source");
    },
    addView({ view }) {
      offers.push(JSON.stringify(view.parameters));
    },
  });
  layer.editable = true;
  return layer;
}

function wordPanel() {
  const source = view("reader", 100);
  const word = {
    id: "word",
    position: { x: 20, y: 10 },
    extent: { x: 10, y: 5 },
    move: "fixed" as const,
    offer: { parameters: { quote: "locator" }, extent: { x: 30, y: 20 } },
  };
  return { ...source, element: { ...source.element, nodes: () => [], anchors: () => [word] } };
}

test("a turned word accepts a connector and makes a linked view only on an outside drop", () => {
  const hooks: Board["hooks"] = {};
  const router = gestures(hooks);
  const offers: string[] = [];
  const layer = wordLayer(hooks, offers);
  const source = wordPanel();
  layer.show([source]);
  const inside = { x: 110, y: 120 };
  const outside = { x: 220, y: 122 };
  expect(hooks.keyAt?.(inside)).toContain("word");
  router.pointerDown(inside);
  router.pointerMove({ x: 110, y: 160 });
  router.pointerUp({ x: 110, y: 160 });
  router.pointerDown(inside);
  router.pointerMove(outside);
  layer.show([{ mount: source.mount, problem: "Access denied" }]);
  router.pointerUp(outside);
  expect(offers).toEqual([]);
  layer.show([source]);
  router.pointerDown(inside);
  router.pointerMove(outside);
  router.pointerUp(outside);
  expect(offers).toEqual(['{"quote":"locator"}']);
});

test("mounted tablets stand upright, keep their grip separate and release old placements", () => {
  const board = boardFor({});
  const moves: string[] = [];
  const layer = new DeskLayer(board, {
    selected: () => undefined,
    choose() {},
    move(entity, point) {
      moves.push([entity.id, point.x, point.y].join(","));
    },
    drop() {},
  });
  const first = view("left", 100);
  layer.show([first]);
  const [tablet] = mountedWindows(board);
  if (!tablet) {
    throw new Error("Missing tablet");
  }
  expect(tablet.id).toBe("mount:left");
  const grip = tablet.panel.toBoard({ x: 100, y: tablet.y + tablet.bar / 2 });
  expect(tablet.panel.onBar(grip)).toBe(true);
  const point = tablet.panel.toBoard({ x: 120, y: 90 + tablet.bar / 2 });
  expect(tablet.panel.onBar(point)).toBe(false);
  expect(point.x).toBeCloseTo(110);
  expect(point.y).toBeCloseTo(120);
  tablet.panel.move(3, 4);
  expect(moves).toEqual([]);
  layer.editable = true;
  tablet.panel.move(3, 4);
  layer.show([]);
  expect(mountedWindows(board)).toEqual([]);
  tablet.panel.move(10, 10);
  expect(moves).toEqual(["left,103,104"]);
});

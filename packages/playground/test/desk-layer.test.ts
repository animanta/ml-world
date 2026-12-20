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

test("a turned placeholder selects inside its saved bounds and drops only on release", () => {
  const hooks: Board["hooks"] = {};
  const log: string[] = [];
  const layer = new DeskLayer(
    { hooks, render: () => {} },
    {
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
    },
  );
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

import { expect, test } from "bun:test";
import { Authority, captureBootstrap, ChangeBuilder } from "ml-collab-codec";
import {
  ElementRegistry,
  applyWorldChanges,
  openWorldSource,
  projectWorld,
} from "@canvas-ir/world-document";
import { boards } from "../src/world/shell-formats";
import { ShellLiveWorld } from "../src/world/shell-live-world";
import { panelWriter } from "../src/world/shell-panel";
import { mountFrames, mountSources } from "../src/world/shot-mounts";

function empty(space: string) {
  const parsed = openWorldSource(`<world id="scene" version="5.1" space="${space}" />`);
  if (!parsed.ok) {
    throw new Error("Invalid fixture");
  }
  return parsed.value;
}

function room() {
  const table = empty("3d");
  const world = projectWorld(table);
  if (!world.ok) {
    throw new Error("Invalid room");
  }
  const builder = new ChangeBuilder(table, { replica: "stage", seq: 1 });
  panelWriter(
    world.value,
    {
      provider: boards,
      view: boards.element,
      target: "board",
      schemaVersion: boards.pair.schemaVersion,
    },
    {
      position: { x: 0, y: 1, z: 0 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      extent: { x: 1.28, y: 0.8 },
      parameters: { width: 640, height: 400, scale: 0.002 },
    },
  )(builder);
  const result = projectWorld(applyWorldChanges(table, builder.changes));
  if (!result.ok) {
    throw new Error("Invalid mount");
  }
  return result.value;
}

function board() {
  const authority = Authority.create("board", "epoch", empty("2d"));
  const { id, version } = boards.definition;
  const bootstrap = {
    document: captureBootstrap(authority, { id, version }),
    actor: "writer",
    replica: "test",
    writable: true,
  };
  return new ShellLiveWorld(
    { bootstrap, dispose: () => {}, submit: () => new Promise(() => {}) },
    boards,
  );
}

test("a room needs access and a confirmed board for the entire shot", () => {
  const world = room();
  expect(() => mountSources(world, { open: () => "forbidden" })).toThrow("Open every");
  const live = board();
  const [source] = mountSources(world, { open: () => live });
  if (!source) {
    throw new Error("Missing board");
  }
  expect(source.document.writable).toBe(false);
  expect(source.document.edit(() => {}).ok).toBe(false);
  const before = source.document.table();
  expect(
    live.edit((builder) => {
      builder.insertNode("$root", 0, {
        id: "card",
        tag: "entity",
        props: { kind: "note", position: { x: 0, y: 1 } },
      });
    }).ok,
  ).toBe(true);
  expect(source.document.table()).toBe(before);
  expect(live.table()).not.toEqual(before);
  expect(source.verify).toThrow("changed");
  expect(() => live.snapshot()).toThrow("saving");
  live.dispose();
});

test("render mode and drawing share the performance clock and release on access loss", () => {
  const live = board();
  const sources = mountSources(room(), { open: () => live });
  const registry = new ElementRegistry();
  let seconds = () => -1;
  registry.install({
    ...boards.element,
    mount(context) {
      expect(context.mode).toBe("render");
      seconds = () => context.time().seconds;
      return boards.element.mount(context);
    },
  });
  const samples: number[] = [];
  const layer = {
    editable: true,
    show: () => {
      samples.push(seconds());
    },
  };
  let restored = false;
  const render = mountFrames(sources, {
    registry,
    layer,
    restore: () => {
      restored = true;
    },
  });
  expect(layer.editable).toBe(false);
  render.draw(525);
  render.draw(1500);
  expect(samples).toEqual([0.525, 1.5]);
  live.dispose();
  expect(render.verify).toThrow("closed");
  render.dispose();
  expect(restored).toBe(true);
  expect(layer.editable).toBe(true);
  expect(render.verify).toThrow("closed");
});

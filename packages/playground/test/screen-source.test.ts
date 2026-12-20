import { expect, test } from "bun:test";
import {
  applyWorldChanges,
  openWorldSource,
  projectWorld,
  worldToSource,
} from "@canvas-ir/world-document";
import { ChangeBuilder } from "ml-collab-codec";
import type { Table } from "ml-collab-codec";
import { addScreen, changeScreen, checkMovie, savedScreen } from "../src/world/screen-source";

const first = { mediaType: "video/mp4", fileId: "opening", sha256: "1".repeat(64), size: 300 };

const second = { ...first, fileId: "cut", sha256: "2".repeat(64) };

const spot = { position: { x: 0, y: 1.3, z: 2 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

function read(source: string) {
  const table = openWorldSource(source);
  if (!table.ok) {
    throw new Error("Invalid source");
  }
  const world = projectWorld(table.value);
  if (!world.ok) {
    throw new Error("Invalid world");
  }
  return { table: table.value, screen: savedScreen(world.value, table.value) };
}

function revise(table: Table, change: (builder: ChangeBuilder) => void) {
  const builder = new ChangeBuilder(table, { replica: "cinema", seq: 1 });
  change(builder);
  return read(worldToSource(applyWorldChanges(table, builder.changes)));
}

function cinema() {
  const room = read('<world id="room" space="3d" version="5.1" />');
  return revise(room.table, (builder) => {
    addScreen(builder, first, spot);
  });
}

test("saved movie, placement and playback mapping survive a new cut and cold reopen", () => {
  const initial = cinema();
  const moved = revise(initial.table, (builder) => {
    changeScreen(builder, first, { ...spot, position: { ...spot.position, x: 2 } });
  });
  const cut = revise(moved.table, (builder) => {
    changeScreen(builder, first, second);
  });
  expect(cut.screen?.file).toEqual(second);
  expect(cut.screen?.entity.position.x).toBe(2);
  expect(cut.screen?.entity.parameters).toEqual({ start: 0, rate: 1, loop: true });
  expect(read(worldToSource(initial.table)).screen?.file).toEqual(first);
  const stale = (builder: ChangeBuilder) => {
    changeScreen(builder, first, "remove");
  };
  expect(() => revise(cut.table, stale)).toThrow("changed");
  const cleared = revise(cut.table, (builder) => {
    changeScreen(builder, second, "remove");
  });
  expect(cleared.screen).toBeUndefined();
  expect(cleared.table.has("cinema/movie")).toBe(false);
});

test("a screen never follows an unpinned or substituted file", () => {
  for (const invalid of [
    { mediaType: "video/webm" },
    { fileId: "https://example.com" },
    { size: 0 },
    { sha256: "g".repeat(64) },
  ]) {
    expect(() => {
      checkMovie({ ...first, ...invalid });
    }).toThrow("MP4");
  }
  const initial = cinema();
  const substitute = (builder: ChangeBuilder) => {
    builder.set("cinema/movie", "shellAsset", second);
  };
  expect(() => revise(initial.table, substitute)).toThrow("version");
});

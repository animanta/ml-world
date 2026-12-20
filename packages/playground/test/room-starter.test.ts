import { expect, test } from "bun:test";
import { applyWorldChanges, openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { ChangeBuilder } from "ml-collab-codec";
import { NEW_WORLD, startScene } from "../src/world/room-starter";
import { isUntouched } from "../src/world/shell-board";

function scene(source: string) {
  const opened = openWorldSource(source);
  if (!opened.ok) {
    throw new Error("Expected a valid World");
  }
  const builder = new ChangeBuilder(opened.value, { replica: "t", seq: 1 });
  startScene(builder);
  const world = projectWorld(applyWorldChanges(opened.value, builder.changes));
  if (!world.ok) {
    throw new Error("Expected a valid scene");
  }
  return world.value;
}

test("starting a blank scene removes only the seed and reopens in scene authoring", () => {
  for (const seed of [NEW_WORLD, NEW_WORLD.replace('version="5"', 'version="3"')]) {
    const world = scene(seed);
    expect(world.space).toBe("3d");
    expect(world.entities.size).toBe(0);
    expect(world.cameras.size).toBe(0);
    expect(isUntouched(world)).toBe(false);
  }
});

test("a late request for a scene cannot replace a saved desk or an existing scene", () => {
  for (const source of [
    NEW_WORLD.replace("3d", "2d"),
    NEW_WORLD.replace('kind="table"', 'kind="note"'),
    NEW_WORLD.replace(
      "</world>",
      '<entity id="chair" kind="mesh" position.x="1" position.y="2" /></world>',
    ),
    '<world id="new-world" version="5" space="3d" />',
  ]) {
    expect(() => scene(source)).toThrow("already been edited");
  }
});

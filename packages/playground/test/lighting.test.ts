import { expect, test } from "bun:test";
import source from "../src/lighting/lighting.world" with { type: "text" };
import { clock, daylightAt } from "../src/lighting/daylight";
import { LightingBoard } from "../src/lighting/model";
import legacy from "./fixtures/lighting-v1.world" with { type: "text" };

test("reopening the lighting board keeps the bake reference and edited lamp position", () => {
  const board = new LightingBoard(source);
  board.moveLamp(2);
  board.movePiece(1);
  const reopened = new LightingBoard(board.source());
  expect(reopened.floor).toEqual(board.floor);
  expect(reopened.piece).toEqual({ x: 1, y: 0.72, z: 0 });
  expect(reopened.lamp).toEqual({ x: 2, y: 2.4, z: -1.6 });
  expect(reopened.texture).toBe("./lighting-floor.png");
});

test("the floor, piece and lights are mesh and light elements", () => {
  const { meshes, lights } = new LightingBoard(source).room;
  expect(meshes.map(({ entity, value }) => [entity.id, value.shape]).sort()).toEqual([
    ["floor", "ground"],
    ["piece", "sphere"],
  ]);
  expect(lights.map(({ entity, value }) => [entity.id, value.type]).sort()).toEqual([
    ["lamp", "point"],
    ["sky", "ambient"],
  ]);
});

test("a board saved before mesh and light components opens as one", () => {
  const board = new LightingBoard(legacy);
  expect(board.source()).toBe(source.trim());
  expect(new LightingBoard(legacy.replace('position.x="-1.5"', 'position.x="1"')).lamp.x).toBe(1);
});

test("the lighting board rejects an unrecognized bake reference", () => {
  for (const file of [source, legacy]) {
    expect(() => new LightingBoard(file.replace("lighting-floor.png", "other.png"))).toThrow(
      "The baked floor must refer to the bundled lighting texture",
    );
  }
});

test("rejects imported positions outside the adjustable range", () => {
  expect(() => new LightingBoard(source.replace('"x":-1.5,"y":2.4', '"x":4,"y":2.4'))).toThrow(
    "Lamp position must be between -3 and 3",
  );
  expect(
    () =>
      new LightingBoard(
        legacy.replace('kind="movable" position.x="0"', 'kind="movable" position.x="-3"'),
      ),
  ).toThrow("Piece position must be between -2 and 2");
});

test("a light the page cannot read is refused, not guessed", () => {
  expect(() => new LightingBoard(source.replace('"type":"point"', '"type":"spot"'))).toThrow(
    "The room cannot read lamp",
  );
  expect(
    () =>
      new LightingBoard(
        source.replace(
          'name="canvas-ir.light" declaration="1.0.0"',
          'name="canvas-ir.light" declaration="2.0.0"',
        ),
      ),
  ).toThrow("The room cannot read");
});

test("the time of day is saved with the board and lights the room for that hour", () => {
  const board = new LightingBoard(source);
  expect(board.hour).toBe(16);
  board.setHour(7.5);
  expect(new LightingBoard(board.source()).hour).toBe(7.5);
  expect(() => {
    board.setHour(30);
  }).toThrow("The hour must be between 4 and 23");

  const noon = daylightAt(13);
  const evening = daylightAt(19.5);
  const night = daylightAt(22);
  expect(noon.direction.y).toBeLessThan(-0.8);
  expect(noon.sunIntensity).toBeGreaterThan(evening.sunIntensity);
  expect(evening.sunColor[2]).toBeLessThan(noon.sunColor[2]);
  expect(night.sunIntensity).toBe(0);
  expect(night.bake).toBeLessThan(noon.bake);
  expect(night.background[0] + night.background[1]).toBeLessThan(0.1);
  expect(clock(7.75)).toBe("07:45");
});

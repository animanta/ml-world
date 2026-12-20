import { expect, test } from "bun:test";
import { BoardDocument } from "../src/ar/board-document";
import { BOARD } from "../src/world/sample-board";

function move(document: BoardDocument, x: number) {
  const node = document.element.nodes().find((item) => item.id === "idea");
  if (!node) {
    throw new Error("Missing card");
  }
  return document.move({ mountId: "cards", node, to: { position: { x, y: 1, z: 0 } } });
}

test("the AR table keeps the board's edit and its own placement separate after reopening", () => {
  const initial = new BoardDocument(BOARD);
  expect(move(initial, 1)).toBe("board");
  const edited = initial.save();
  expect(move(initial, 8)).toBe("table");
  const saved = initial.save();
  const restored = new BoardDocument(saved);
  expect(restored.mount.placements.has("idea")).toBe(true);
  expect(restored.element.nodes().find((item) => item.id === "idea")?.position.x).toBeCloseTo(1);
  expect(move(restored, 2)).toBe("board");
  const returned = new BoardDocument(restored.save());
  expect(returned.mount.placements.size).toBe(0);
  expect(returned.element.nodes().find((item) => item.id === "idea")?.position.x).toBeCloseTo(2);
  expect(new BoardDocument(edited).mount.placements.size).toBe(0);
});

test("the AR table refuses malformed copies and rooms in place of boards", () => {
  expect(() => new BoardDocument("")).toThrow();
  expect(() => new BoardDocument("{}")).toThrow();
  expect(() => new BoardDocument(JSON.stringify({ board: BOARD, room: BOARD }))).toThrow();
});

test("a new AR table fits cards sized by width and height parameters", () => {
  const { element } = new BoardDocument(BOARD);
  const space = element.space();
  for (const { position, extent } of element.nodes()) {
    expect(Math.abs(position.x) + extent.x).toBeLessThan(space.x);
    expect(Math.abs(position.y) + extent.y).toBeLessThan(space.y);
  }
});

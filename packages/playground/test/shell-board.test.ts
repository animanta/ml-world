import { expect, test } from "bun:test";
import { openWorldSource, projectWorld } from "@canvas-ir/world-document";
import { isUntouched } from "../src/world/shell-board";

function world(source: string) {
  const table = openWorldSource(source);
  if (!table.ok) {
    throw new Error("Expected a World");
  }
  const projected = projectWorld(table.value);
  if (!projected.ok) {
    throw new Error("Expected a valid World");
  }
  return projected.value;
}

test("only a World as Animanta creates it counts as untouched", () => {
  const created =
    '<world id="new-world" version="3" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>';
  expect(isUntouched(world(created))).toBe(true);
  expect(
    isUntouched(
      world(
        created.replace(
          "</world>",
          '<entity id="a" kind="note" position.x="1" position.y="1" /></world>',
        ),
      ),
    ),
  ).toBe(false);
  expect(isUntouched(world('<world id="b" version="3" space="2d" />'))).toBe(false);
});

test("release data survives Z85", async () => {
  const { encodeZ85 } = await import("../scripts/release-data");
  const { decodeZ85 } = await import("../src/world/release-data");
  const bytes = Uint8Array.from([...Array(1001).keys()], (index) => (index * 37) % 256);
  const text = encodeZ85(bytes);
  expect(text).not.toMatch(/["\\]/u);
  expect(decodeZ85(text, bytes.length)).toEqual(bytes);
  expect(encodeZ85(Uint8Array.of(0x86, 0x4f, 0xd2, 0x6f, 0xb5, 0x59, 0xf7, 0x5b))).toBe(
    "HelloWorld",
  );
});

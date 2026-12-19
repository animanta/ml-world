import { expect, test } from "bun:test";
import type { ActionDeclaration } from "@canvas-ir/world-document";
import { authorFields, parseInput } from "../src/world/mount-actions";

const action: ActionDeclaration = {
  role: "author",
  writes: [],
  params: {
    type: "object",
    properties: {
      itemId: { type: "string" },
      opacity: { type: "number", minimum: 0, maximum: 1 },
      locked: { type: "boolean" },
    },
    required: ["itemId", "opacity"],
  },
};

test("mounted source controls preserve required fields, numeric limits and false values", () => {
  expect(authorFields(action)).toEqual([
    { key: "itemId", schema: { type: "string" }, required: true },
    { key: "opacity", schema: { type: "number", minimum: 0, maximum: 1 }, required: true },
    { key: "locked", schema: { type: "boolean" }, required: false },
  ]);
  expect(parseInput("007", "string")).toBe("007");
  expect(parseInput("0.35", "number")).toBe(0.35);
  expect(parseInput("0", "integer")).toBe(0);
  expect(parseInput("false", "boolean")).toBe(false);
  expect(authorFields({ role: "author", writes: [] })).toEqual([]);
});

test("source tools exclude privileged roles, host parameter writes and unsupported schemas", () => {
  expect(authorFields({ ...action, role: "system" })).toBeUndefined();
  expect(authorFields({ ...action, role: "player" })).toBeUndefined();
  expect(authorFields({ ...action, writes: ["scale"] })).toBeUndefined();
  expect(
    authorFields({ ...action, params: { ...action.params, required: ["missing"] } }),
  ).toBeUndefined();
  expect(authorFields({ ...action, params: { ...action.params, oneOf: [{}] } })).toBeUndefined();
  expect(
    authorFields({
      ...action,
      params: { type: "object", properties: { points: { type: "array" } } },
    }),
  ).toBeUndefined();
});

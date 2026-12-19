import { expect, test } from "bun:test";
import {
  boards,
  hosted,
  installProvider,
  providerFor,
  providers,
} from "../src/world/shell-formats";
import { ShellDocuments } from "../src/world/shell-mounts";

function view(name: string) {
  return {
    ...boards.element,
    formats: ["example.score", "runtime-example"],
    declaration: { ...boards.element.declaration, name },
  };
}

const stage = view("example.stage");

const sheet = view("example.sheet");

const score = {
  ...boards,
  format: "runtime-example",
  definition: { ...boards.definition, id: "runtime-example" },
  pair: { ...boards.pair, formatId: "runtime-example" },
  element: stage,
  elements: [stage, sheet],
  deskUnitsPerMeter: 320,
};

test("two compatible views share a hosted picker entry and retain standalone aliases", async () => {
  const documents = new ShellDocuments((request) => {
    expect(request).toMatchObject({ formats: [boards.pair, score.pair] });
    return Promise.resolve({ status: "forbidden" });
  }, "https://example.org");
  const count = providers.length;
  try {
    installProvider(score);
    expect(() => {
      installProvider(score);
    }).toThrow();
    expect(await documents.choose()).toEqual({ failure: "forbidden" });
    const provider = hosted(score.pair);
    if (!provider) {
      throw new Error("Missing installed provider");
    }
    expect(provider.elements).toHaveLength(2);
    for (const format of stage.formats) {
      const ref = { format, target: "one", id: "ref", formatVersion: score.pair.schemaVersion };
      expect(providerFor(ref, { id: "pin", ...sheet.declaration })).toBe(provider);
      expect(providerFor(ref, { id: "pin", ...boards.element.declaration })).toBeUndefined();
      expect(providerFor({ ...ref, revision: 3 })).toBeUndefined();
      expect(providerFor({ ...ref, formatVersion: "unknown" })).toBeUndefined();
    }
  } finally {
    providers.splice(count);
    documents.dispose();
  }
});

test("a mismatched schema, ambiguous view or invalid scale cannot enter the picker", () => {
  expect(() => {
    installProvider({ ...score, definition: boards.definition });
  }).toThrow();
  expect(() => {
    installProvider({ ...score, elements: [stage, stage] });
  }).toThrow();
  expect(() => {
    installProvider({ ...score, deskUnitsPerMeter: 0 });
  }).toThrow();
  expect(hosted(score.pair)).toBeUndefined();
});

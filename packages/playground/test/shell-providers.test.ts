import { expect, test } from "bun:test";
import {
  boards,
  previousBoards,
  versionFiveBoards,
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
    expect(request).toMatchObject({
      formats: [boards.pair, versionFiveBoards.pair, previousBoards.pair, score.pair],
    });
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

test("a changed provider pin fails before opening the source while older references still resolve", () => {
  const count = providers.length;
  const origin = { uri: "urn:example:score", digest: "sha256-example" };
  const ref = { format: score.format, target: "one", id: "ref" };
  try {
    installProvider(score, origin);
    const pin = { id: "view", ...sheet.declaration, package: origin };
    expect(providerFor(ref, pin)?.pair).toEqual(score.pair);
    expect(providerFor(ref, { ...pin, package: { ...origin, digest: "other" } })).toBeUndefined();
    expect(providerFor(ref, { ...pin, implementation: "99.0.0" })).toBeUndefined();
    expect(providerFor(ref, { id: "legacy", ...stage.declaration })?.pair).toEqual(score.pair);
  } finally {
    providers.splice(count);
  }
});

test("all hosted World generations have distinct schemas and a single default", () => {
  const ref = { format: boards.format, target: "one", id: "ref" };
  expect(providerFor(ref)).toBe(boards);
  expect(providerFor({ ...ref, formatVersion: "4" })).toBe(previousBoards);
  expect(providerFor({ ...ref, formatVersion: "5" })).toBe(versionFiveBoards);
  expect(providerFor({ ...ref, formatVersion: "5.1" })).toBe(boards);
});

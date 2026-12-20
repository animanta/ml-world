import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { createAllocator, defineDocumentSchema, parseDocument, toTable } from "ml-collab-codec";
import type { JsonObject } from "ml-collab-codec";
import { STILL, checkProvider } from "@canvas-ir/world-document";
import type { LiveDocument, MountedElement } from "@canvas-ir/world-document";
import { docong } from "../src/world/docong";
import { pagesOf } from "../src/world/docong-pages";

const schema = defineDocumentSchema(docong.definition);

function table(text: string) {
  const parsed = parseDocument(
    `<dg-document id="port" kind="template" locale="en-US" title="A harbour">
    <dg-template id="letter"><dg-body>
      <dg-paragraph id="intro">${text}</dg-paragraph>
      <dg-paragraph id="end">${"Safe passage. ".repeat(82)}</dg-paragraph>
    </dg-body></dg-template>
  </dg-document>`,
    schema,
  );
  if (!parsed.ok) {
    throw new Error(JSON.stringify(parsed.diagnostics));
  }
  return toTable(parsed.value, createAllocator());
}

function reader(text: string, parameters: JsonObject = {}) {
  const source = table(text);
  const document: LiveDocument = {
    format: docong.format,
    formatVersion: "5",
    writable: false,
    table: () => source,
    subscribe: () => () => {},
    edit: () => {
      throw new Error("Unexpected source write");
    },
  };
  return docong.element.mount({
    document,
    parameters,
    changed() {},
    mode: "edit",
    time: () => STILL,
  });
}

function anchors(view: MountedElement) {
  if (!view.anchors) {
    throw new Error("No anchors");
  }
  return view.anchors();
}

function anchor(view: MountedElement, id: string) {
  const found = anchors(view).find((item) => item.id === id);
  if (!found) {
    throw new Error("Missing " + id);
  }
  return found;
}

test("the Docong reader uses the exact published v5 schema", () => {
  checkProvider(docong);
  const bytes = JSON.stringify(docong.definition);
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(
    "516720f90207b480e9470a0da046d8f13a9008ae5520c0b11328733e88354934",
  );
});

test("a quote references the same word across reflow, inline splits and a fresh mount", () => {
  const source = "lantern blue lantern";
  const view = reader(source);
  const [first, , third] = pagesOf(table(source))[0] ?? [];
  if (!first || !third) {
    throw new Error("Missing repeated words");
  }
  expect(first.id).not.toBe(third.id);
  const offer = anchor(view, third.id).offer;
  if (!offer) {
    throw new Error("Missing offer");
  }
  expect(JSON.stringify(offer)).not.toContain("lantern");
  const updated = "The lantern blue lan<dg-span>tern</dg-span>";
  const sticker = reader(updated, offer.parameters);
  expect(anchor(sticker, "source").follow).toBe(third.id);
  expect(sticker.space().x).toBeLessThan(view.space().x);
  expect(reader("lantern blue", offer.parameters).anchors?.()).toEqual([]);
  expect(reader("lantern blue lantern lantern", offer.parameters).anchors?.()).toEqual([]);
});

test("a pinned page stays independent while the reader follows a quoted word", () => {
  const view = reader("departure");
  const id = anchors(view)[0]?.id;
  if (!id) {
    throw new Error("Missing first word");
  }
  anchor(view, "next").activate?.();
  expect(anchors(view).some((word) => word.id === id)).toBe(false);
  const page = anchor(view, "pin").open;
  if (!page) {
    throw new Error("Missing page");
  }
  const separate = reader("departure", page.parameters);
  const before = anchors(separate);
  expect(before.length).toBeGreaterThan(0);
  expect(before.some((word) => word.id === "next" || word.id === "pin")).toBe(false);
  expect(view.focusAnchor?.(id)).toBe(true);
  expect(anchor(view, id).id).toBe(id);
  expect(anchors(separate)).toEqual(before);
  expect(separate.focusAnchor?.(id)).toBe(false);
});

test("page anchors exclude inline comments", () => {
  const source = table(
    'Before<dg-comment id="annotation"><dg-message id="hidden">Private</dg-message></dg-comment> after',
  );
  const words = pagesOf(source)
    .flat()
    .map((word) => word.text);
  expect(words.slice(0, 2)).toEqual(["Before", "after"]);
  expect(words).not.toContain("Private");
});

test("a surviving quote can reopen a reader on the quoted page", () => {
  const view = reader("departure");
  const id = anchors(view)[0]?.id;
  anchor(view, "next").activate?.();
  const word = anchors(view).find((item) => item.offer);
  const sticker = reader("departure", word?.offer?.parameters);
  const reopened = reader("departure", anchor(sticker, "source").open?.parameters);
  expect(anchors(reopened).some((item) => item.id === word?.id)).toBe(true);
  expect(anchors(reopened).some((item) => item.id === id)).toBe(false);
});

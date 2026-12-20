// Brings a World document to the content of another World as Codec writes:
// the root's properties are set, and elements are matched by ID, so what did
// not change is not written. The Playground saves its whole board as a World;
// this turns each save into the few changes Shell stores.
import { worldToJson } from "@canvas-ir/world-document";
import { ROOT_ID } from "ml-collab-codec";
import type { ChangeBuilder, JsonObject, JsonValue, NodeSpec, Table } from "ml-collab-codec";

/** An element as `worldToJson` gives it. */
interface Element {
  readonly id?: string;
  readonly tag: string;
  readonly props: JsonObject;
  readonly content?: readonly unknown[];
}

function isElement(item: unknown): item is Element {
  return typeof item === "object" && item !== null && "tag" in item;
}

function same(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

function specOf(element: Element): NodeSpec {
  return {
    tag: element.tag,
    ...(element.id === undefined ? {} : { id: element.id }),
    props: element.props,
    children: (element.content ?? []).map((item) =>
      isElement(item) ? specOf(item) : String(item),
    ),
  };
}

/** Preserve the complete subtree, including private drawing metadata, when changing documents. */
export function rootItem(table: Table, id: string) {
  const root = worldToJson(table).root as Element;
  const item = root.content?.filter(isElement).find((child) => child.id === id);
  if (!item) {
    throw new Error("Expected a top-level item");
  }
  return specOf(item);
}

/** An element in the document, by its row, and what it has and should have. */
interface Change {
  readonly row: string;
  readonly from: Element;
  readonly to: Element;
  /** The board this writer actually saw before editing. */
  readonly base?: Element;
}

function isRecord(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface Fields {
  readonly base: JsonObject;
  readonly current: JsonObject;
  readonly target: JsonObject;
}

type WriteField = (path: string[], value: JsonValue | undefined) => void;

function nestedFields(
  base: JsonValue | undefined,
  current: JsonValue | undefined,
  target: JsonValue | undefined,
): Fields | undefined {
  if (isRecord(current) && isRecord(target) && (base === undefined || isRecord(base))) {
    return { base: base ?? {}, current, target };
  }
  return undefined;
}

// Compare against the writer’s view, even when a newer revision has arrived.
// Objects merge by key. A removed or non-object parent supersedes stale child
// edits. Explicit replacements, arrays and scalar conflicts use the last write.
function syncFields(write: WriteField, path: string[], { base, current, target }: Fields): void {
  for (const key of new Set([...Object.keys(base), ...Object.keys(target)])) {
    const before = base[key];
    const live = current[key];
    const next = target[key];
    if (same(before, next) || same(live, next)) {
      continue;
    }
    const field = [...path, key];
    const nested = nestedFields(before, live, next);
    if (nested) {
      syncFields(write, field, nested);
    } else if (!(isRecord(before) && isRecord(next))) {
      write(field, next);
    }
  }
}

function syncProps(builder: ChangeBuilder, { row, from, to, base }: Change): void {
  syncFields(
    (path, value) => {
      builder.set(row, path, value);
    },
    [],
    {
      base: base?.props ?? from.props,
      current: from.props,
      target: to.props,
    },
  );
}

/** Whether every child is an element with an ID, so children can be matched by it. */
function keyed(content: readonly unknown[]): content is readonly (Element & { id: string })[] {
  return content.every((item) => isElement(item) && item.id !== undefined);
}

function replaceChildren(builder: ChangeBuilder, row: string, to: readonly unknown[]): void {
  for (const child of [...(builder.read(row)?.children ?? [])]) {
    builder.deleteNode(child);
  }
  to.forEach((item, index) => {
    builder.insertNode(row, index, isElement(item) ? specOf(item) : String(item));
  });
}

function syncChildren(builder: ChangeBuilder, { row, from, to, base }: Change): void {
  const before = from.content ?? [];
  const after = to.content ?? [];
  if (same(before, after)) {
    return;
  }
  if (!keyed(before) || !keyed(after)) {
    replaceChildren(builder, row, after);
    return;
  }
  syncKeyed(builder, { row, before, after }, seenChildren(base));
}

type Named = Element & { id: string };

function seenChildren(base?: Element) {
  const original = base?.content ?? [];
  return base && keyed(original) ? new Map(original.map((child) => [child.id, child])) : undefined;
}

function unchangedOrDeleted(
  previous: Element | undefined,
  old: Element | undefined,
  child: Element,
) {
  return previous && (!old || same(previous, child));
}

function syncKeyed(
  builder: ChangeBuilder,
  { row, before, after }: { row: string; before: readonly Named[]; after: readonly Named[] },
  seen: Map<string, Named> | undefined,
) {
  const wanted = new Map(after.map((child) => [child.id, child]));
  for (const child of before) {
    if (!wanted.has(child.id) && (!seen || seen.has(child.id))) {
      builder.deleteNode(child.id);
    }
  }
  const kept = new Map(before.map((child) => [child.id, child]));
  after.forEach((child, index) => {
    const old = kept.get(child.id);
    const previous = seen?.get(child.id);
    if (unchangedOrDeleted(previous, old, child)) {
      return;
    }
    if (old) {
      syncElement(builder, {
        row: child.id,
        from: old,
        to: child,
        ...(previous ? { base: previous } : {}),
      });
    } else {
      const length = builder.read(row)?.children.length ?? 0;
      builder.insertNode(row, Math.min(index, length), specOf(child));
    }
  });
}

function syncElement(builder: ChangeBuilder, change: Change): void {
  if (change.from.tag !== change.to.tag) {
    builder.setTag(change.row, change.to.tag);
  }
  syncProps(builder, change);
  syncChildren(builder, change);
}

/** Mounts have their own live writes, including pins for any provider's views. */
function withLiveMounts(from: Element, to: Element): Element {
  const current = from.content ?? [];
  const pending = to.content ?? [];
  const pins = new Set<unknown>();
  for (const node of [...current, ...pending]) {
    if (isElement(node) && node.tag === "entity" && node.props.document !== undefined) {
      pins.add(node.props.component);
    }
  }
  const mounted = (node: unknown) =>
    isElement(node) &&
    (node.tag === "document" ||
      (node.tag === "component" && node.id !== undefined && pins.has(node.id)) ||
      (node.tag === "entity" && node.props.document !== undefined));
  const ordinary = pending.filter((node) => !mounted(node));
  return { ...to, content: [...ordinary, ...current.filter(mounted)] };
}

/** Writes what makes the builder's World match `target`. The root keeps its own ID. */
export function syncWorld(
  builder: ChangeBuilder,
  target: Table,
  options?: { keepMounts: boolean; base?: Table },
): void {
  const from = worldToJson(builder.current()).root as Element;
  const opened = worldToJson(target).root as Element;
  // Opening upgrades the root's version; the stored World keeps its own.
  const version = from.props.version ?? opened.props.version ?? null;
  const to: Element = { ...opened, props: { ...opened.props, version } };
  syncElement(builder, {
    row: ROOT_ID,
    ...(options?.base ? { base: worldToJson(options.base).root } : {}),
    from,
    to: options?.keepMounts ? withLiveMounts(from, to) : to,
  });
}

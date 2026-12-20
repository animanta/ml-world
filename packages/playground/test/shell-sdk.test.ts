import { expect, test } from "bun:test";
import {
  Authority,
  captureBootstrap,
  createAllocator,
  defineDocumentSchema,
  parseDocument,
  toTable,
} from "ml-collab-codec";
import { boardIcon, worldIcons } from "../src/world/shell-icons";
import { shellWorldDefinition } from "../src/world/shell-authoring";
import { ShellDocuments } from "../src/world/shell-mounts";
import type { MountRequest, MountOutcome } from "../src/world/shell-mounts";
import { Navigation } from "../src/world/shell-navigation";
import type { WorldSdk } from "../src/world/shell-sdk";

function mounted(target: string, writable: boolean): Extract<MountOutcome, { status: "opened" }> {
  // Shell stores the World at the schema version its format was registered with.
  const parsed = parseDocument(
    `<world id="board" version="${shellWorldDefinition.version}" space="2d" />`,
    defineDocumentSchema(shellWorldDefinition),
  );
  if (!parsed.ok) {
    throw new Error("Bad board");
  }
  const authority = Authority.create(target, "epoch", toTable(parsed.value, createAllocator()));
  const { id, version } = shellWorldDefinition;
  const bootstrap = {
    document: captureBootstrap(authority, { id, version }),
    actor: "viewer",
    replica: target,
    writable,
  };
  return {
    status: "opened",
    formatId: id,
    schemaVersion: version,
    target,
    connection: {
      bootstrap,
      dispose: () => {},
      submit: () => Promise.reject(new Error("Unexpected edit")),
    },
  };
}

function host() {
  const calls: { request: MountRequest; finish: (result: MountOutcome) => void }[] = [];
  const documents = new ShellDocuments(
    (request) =>
      new Promise((resolve) => {
        calls.push({ request, finish: resolve });
      }),
    "https://example.org",
  );
  function cancelled(index: number) {
    return calls[index]?.request.signal?.aborted;
  }
  return { calls, documents, cancelled };
}

test("one picker offers bundled pairs and reopens the selected target without a picker", async () => {
  const { calls, documents } = host();
  const pair = { formatId: shellWorldDefinition.id, schemaVersion: shellWorldDefinition.version };
  const chosen = documents.choose();
  const picker = calls[0]?.request;
  expect(picker).toMatchObject({
    formats: [pair, { ...pair, schemaVersion: "5" }, { ...pair, schemaVersion: "4" }],
  });
  expect(picker).not.toHaveProperty("target");
  expect(picker).not.toHaveProperty("formatId");
  expect(picker).not.toHaveProperty("schemaVersion");
  calls[0]?.finish(mounted("board", false));
  const reference = { target: "board", ...pair };
  expect(await chosen).toEqual(reference);
  documents.releaseUnused("board");
  documents.request(["board"]);
  expect(calls[1]?.request).toMatchObject(reference);
  expect(calls[1]?.request).not.toHaveProperty("formats");
  documents.dispose();
});

test("an unadvertised pair is released before joining the World replica", async () => {
  const { calls, documents } = host();
  let released = 0;
  for (const mismatch of [{ formatId: "other" }, { schemaVersion: "unknown" }]) {
    const chosen = documents.choose();
    const result = mounted("board", true);
    calls.at(-1)?.finish({
      ...result,
      ...mismatch,
      connection: {
        ...result.connection,
        dispose() {
          released += 1;
        },
      },
    });
    expect(await chosen).toEqual({ failure: "unsupported" });
    expect(documents.open("board")).toBe("unavailable");
  }
  expect(released).toBe(2);
  documents.dispose();
});

test("Shell receives concurrent requests once per target and cancellation frees one slot", async () => {
  const { calls, documents, cancelled } = host();
  documents.request(["one", "two", "one", "three", "four", "five"]);
  expect(calls.map((call) => call.request.target)).toEqual(["one", "two", "three", "four"]);
  expect(await documents.choose()).toEqual({ failure: "unavailable" });
  documents.request(["two", "three", "four", "five"]);
  expect(cancelled(0)).toBe(true);
  expect(cancelled(1)).toBe(false);
  expect(calls[4]?.request.target).toBe("five");
  calls[0]?.finish(mounted("one", true));
  calls[1]?.finish({ status: "forbidden" });
  await Bun.sleep(0);
  expect(documents.open("one")).toBe("unavailable");
  expect(documents.open("two")).toBe("forbidden");
  documents.request(["two", "three", "four", "five", "six"]);
  expect(calls[5]?.request.target).toBe("six");
  documents.dispose();
  expect(cancelled(5)).toBe(true);
});

test("revocation closes only the affected replica and stale handles cannot edit", async () => {
  const { calls, documents } = host();
  documents.request(["writer", "reader"]);
  calls[0]?.finish(mounted("writer", true));
  calls[1]?.finish(mounted("reader", false));
  await Bun.sleep(0);
  const writer = documents.open("writer");
  const reader = documents.open("reader");
  if (typeof writer === "string" || typeof reader === "string") {
    throw new Error("Missing document");
  }
  expect(writer.writable).toBe(true);
  expect(reader.writable).toBe(false);
  calls[0]?.request.onClosed?.("forbidden");
  expect(writer.writable).toBe(false);
  expect(documents.open("reader")).toBe(reader);
  expect(documents.open("writer")).toBe("forbidden");
  documents.dispose();
});

function navigationHost(features: { contentsIcons?: number } = {}) {
  const snapshots: { rows: object[]; active: string | undefined }[] = [];
  const rows: string[] = [];
  let contents: Parameters<WorldSdk["connectContents"]>[0] | undefined;
  let search: Parameters<WorldSdk["connectDocumentSearch"]>[0] | undefined;
  const dispose = () => {};
  const sdk = {
    discoverHost: () => Promise.resolve(features),
    connectContents(options) {
      contents = options;
      return {
        dispose,
        activate: dispose,
        update(items, active) {
          snapshots.push({ rows: items, active });
          rows.push(...items.map((item) => item.id));
        },
      };
    },
    connectDocumentSearch(options) {
      search = options;
      return { dispose, invalidate: dispose };
    },
  } satisfies Pick<WorldSdk, "connectContents" | "connectDocumentSearch" | "discoverHost">;
  const navigation = new Navigation(sdk, "https://example.org");
  return { navigation, rows, contents, search, snapshots };
}

test("Contents and Search share jumps, keep duplicate labels distinct and reject stale IDs", () => {
  const { navigation, rows, contents, search } = navigationHost();
  const jumps: string[] = [];
  navigation.jump = (key) => {
    jumps.push(key);
    return true;
  };
  navigation.update([
    { key: "one", label: "Chair" },
    { key: "two", label: "Chair" },
  ]);
  const [first, second] = rows;
  if (!first || !second || !contents || !search) {
    throw new Error("Missing channels");
  }
  expect(search.find("chair", new AbortController().signal).map((item) => item.id)).toEqual(rows);
  expect(search.find("chair", AbortSignal.abort())).toEqual([]);
  contents.select(first);
  contents.select(first);
  search.select(second);
  expect(jumps).toEqual(["one", "one", "two"]);
  navigation.update([]);
  expect(contents.select(first)).toBe(false);
  navigation.dispose();
});

test("declining one saved reference leaves the next mount usable", async () => {
  const { calls, documents } = host();
  documents.request(["first", "second"]);
  calls[0]?.finish({ status: "forbidden" });
  calls[1]?.finish(mounted("second", true));
  await Bun.sleep(0);
  expect(documents.open("first")).toBe("forbidden");
  expect(documents.open("second")).toMatchObject({ writable: true });
  documents.request(["first", "second"]);
  expect(calls).toHaveLength(2);
  documents.dispose();
});

test("Contents adds icons after discovery without changing row IDs, parents or selection", async () => {
  const { navigation, snapshots } = navigationHost({ contentsIcons: 1 });
  navigation.update([
    { key: "art", label: "Art", icon: boardIcon("figure") },
    { key: "name", parent: "art", label: "Name", icon: boardIcon("text") },
    { key: "hidden", label: "Search only", textOnly: true },
  ]);
  navigation.activate("name");
  const art = { id: "1", parentId: null, label: "Art" };
  const name = { id: "2", parentId: "1", label: "Name" };
  await Promise.resolve();
  expect(snapshots).toEqual([
    { rows: [art, name], active: undefined },
    {
      rows: [
        { ...art, iconPath: worldIcons.picture },
        { ...name, iconPath: worldIcons.text },
      ],
      active: "2",
    },
  ]);
  navigation.dispose();
});

test("legacy and disposed channels never receive icon fields", async () => {
  const legacy = navigationHost();
  const closed = navigationHost({ contentsIcons: 1 });
  const rows = [{ key: "box", label: "Box", icon: "mesh" as const }];
  closed.navigation.update(rows);
  closed.navigation.dispose();
  await Promise.resolve();
  legacy.navigation.update(rows);
  for (const host of [legacy, closed]) {
    expect(host.snapshots).toEqual([
      { rows: [{ id: "1", parentId: null, label: "Box" }], active: undefined },
    ]);
  }
  legacy.navigation.dispose();
});

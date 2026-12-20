import { expect, test } from "bun:test";
import { RecordingContext, Scene } from "canvas-ir";
import { Tools, drawingPackages } from "../src/tools";
import type { ToolHost, ToolPackage, CreationTool } from "../src/tools";
import { toolCatalog } from "../src/tool-package";
import { TOOLS } from "../src/inspector";
import { TOOL_KEYS } from "../src/board-types";
import type { TextOwner } from "../src/text-input";

function recorder() {
  return new RecordingContext({
    measureText: (text) => ({
      width: text.length * 8,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: text.length * 8,
      actualBoundingBoxAscent: 12,
      actualBoundingBoxDescent: 4,
      fontBoundingBoxAscent: 13,
      fontBoundingBoxDescent: 4,
    }),
  });
}

function fixture(packages: readonly ToolPackage[] = drawingPackages) {
  const ids: string[] = [];
  const links: string[] = [];
  let owner: TextOwner | undefined;
  const text = {
    active: false,
    take(_value: string, _at: unknown, entry: TextOwner) {
      owner = entry;
    },
    release() {
      const previous = owner;
      owner = undefined;
      previous?.onBlur();
    },
  };
  const host: ToolHost = {
    scene: () => new Scene(new RecordingContext().getDocument()),
    pixel: () => 1,
    toWorld: (point) => point,
    snap: () => null,
    keyAt: (point) => (point.x < 10 ? "left" : "right"),
    boxOf: () => null,
    connect(from, to) {
      links.push(String(from.key) + "-" + String(to.key));
    },
    commit(id, draw) {
      draw(recorder());
      ids.push(id);
    },
    recorder: {},
    stage: { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as HTMLElement,
    redraw() {},
    text: () => text,
    log() {},
  };
  return { tools: new Tools(host, packages), ids, links, editor: () => owner };
}

const start = { x: 0, y: 0 };

function drag(tools: Tools, name: string) {
  tools.current = name;
  expect(tools.down(start, false)).toBe(true);
  tools.move({ x: 40, y: 25 }, true);
  tools.up();
}

test("default packages keep board shortcuts and commit each gesture once", () => {
  const { tools, ids, links } = fixture();
  expect(tools.entries).toEqual([...TOOLS]);
  expect(TOOL_KEYS).toEqual({
    v: "select",
    p: "pen",
    r: "rect",
    o: "ellipse",
    t: "text",
    a: "arrow",
  });
  expect(tools.down(start, false)).toBe(false);
  for (const name of ["rect", "ellipse", "pen", "arrow"]) {
    drag(tools, name);
  }
  expect(ids.map((id) => id.split("-")[1])).toEqual(["rect", "ellipse", "pen"]);
  expect(links).toEqual(["left-right"]);
  expect(tools.overCards).toBe(true);
  tools.current = "pen";
  tools.down(start, false);
  tools.move({ x: 5, y: 10 }, false);
  tools.cancel();
  tools.up();
  expect(ids).toHaveLength(3);
});

test("the text editor stays active through pointer up and discards Escape", () => {
  const { tools, ids, editor } = fixture();
  for (const key of ["Escape", "Enter"]) {
    drag(tools, "text");
    expect(tools.cursor).toBe("text");
    editor()?.onInput("Hello", 5);
    expect(editor()?.onKey({ key } as KeyboardEvent)).toBe(true);
  }
  expect(ids).toHaveLength(1);
  expect(ids[0]).toStartWith("drawn-text-");
});

const stamp: CreationTool = {
  name: "stamp",
  text: "Stamp",
  key: "S",
  cursor: "copy",
  begin({ host, nextId }) {
    return {
      finish() {
        host.commit(nextId(), (ctx) => {
          ctx.fillRect(0, 0, 10, 10);
        });
      },
    };
  },
};

test("an independent package supplies its own control, shortcut, cursor and creation", () => {
  const { tools, ids } = fixture([{ id: "sample", tools: [stamp] }]);
  expect(tools.entries.map((item) => item.text)).toEqual(["Select", "Stamp"]);
  expect(tools.shortcut("p")).toBeUndefined();
  expect(tools.shortcut("s")).toBe("stamp");
  drag(tools, "stamp");
  expect(tools.cursor).toBe("copy");
  expect(ids[0]).toStartWith("drawn-stamp-");
});

test("tool packages cannot replace selection, another name or another key", () => {
  for (const tool of [
    { ...stamp, name: "select" },
    { ...stamp, name: "pen" },
    { ...stamp, key: "r" },
  ]) {
    expect(() => toolCatalog([...drawingPackages, { id: "bad", tools: [tool] }])).toThrow();
  }
});

import { CONNECTABLE, connectable } from "./connectable";
import type { Connectable } from "./connectable";
import { textSink } from "./controls";
import type { Point } from "canvas-ir";
import {
  penStroke,
  previewArrow,
  previewHeld,
  previewPen,
  previewShape,
  previewText,
  recordPen,
  recordShape,
  recordText,
} from "./tool-drawing";
import type { Editor } from "./tool-drawing";
import type { CreationTool, ToolContext, ToolPackage, ToolSession } from "./tool-package";

function pen({ host, style, place, nextId }: ToolContext, screen: Point): ToolSession {
  const points = [place(screen)];
  return {
    move(at) {
      points.push(host.toWorld(at));
    },
    preview(overlay) {
      if (points.length > 1) {
        previewPen(overlay, points, style);
      }
    },
    finish() {
      if (points.length < 2) {
        host.redraw();
        return;
      }
      const { simple, pieces } = penStroke(points, host.pixel());
      const ink = { ...style };
      host.commit(nextId(), (ctx) => {
        recordPen(ctx, pieces, ink);
      });
      host.log(
        `pen: ${String(points.length)} points, simplified to ${String(simple.length)}, fitted with ${String(pieces.length)} curves`,
      );
    },
  };
}

function square(from: Point, to: Point) {
  const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return {
    x: from.x + Math.sign(to.x - from.x || 1) * side,
    y: from.y + Math.sign(to.y - from.y || 1) * side,
  };
}

function shapeTool(round: boolean): CreationTool["begin"] {
  return ({ host, style, place, nextId }, screen) => {
    const from = place(screen);
    let to = from;
    return {
      move(at, shift) {
        const end = place(at);
        to = shift ? square(from, end) : end;
      },
      preview(overlay) {
        previewShape(overlay, { from, to, round }, style);
      },
      finish() {
        const shape = {
          round,
          x: Math.min(from.x, to.x),
          y: Math.min(from.y, to.y),
          w: Math.abs(to.x - from.x),
          h: Math.abs(to.y - from.y),
        };
        if (shape.w < 1 && shape.h < 1) {
          host.redraw();
          return;
        }
        const ink = { ...style };
        host.commit(nextId(), (ctx) => {
          recordShape(ctx, shape, ink);
        });
        host.log(`${round ? "ellipse" : "rect"} ${shape.w.toFixed(0)} × ${shape.h.toFixed(0)}`);
      },
    };
  };
}

function arrowTarget(host: ToolContext["host"], screen: Point) {
  const key = host.keyAt(screen);
  if (
    key?.startsWith("board:") &&
    host.scene().getGroup(key.slice(6))?.meta?.connectable === false
  ) {
    return null;
  }
  return key;
}

function arrow({ host, style }: ToolContext, screen: Point): ToolSession {
  const from = host.toWorld(screen);
  const key = arrowTarget(host, screen);
  let over = key;
  let to = from;
  return {
    move(at) {
      to = host.toWorld(at);
      over = arrowTarget(host, at);
    },
    preview(overlay) {
      for (const held of [key, over]) {
        const box = held ? host.boxOf(held) : null;
        if (held && box) {
          const meta = held.startsWith("board:")
            ? host.scene().getGroup(held.slice(6))?.meta
            : undefined;
          previewHeld(overlay, box, connectable(meta?.interfaces));
        }
      }
      previewArrow(overlay, { from, to }, style.stroke);
    },
    finish() {
      if (
        (key !== null && key === over) ||
        Math.hypot(to.x - from.x, to.y - from.y) < 8 * host.pixel()
      ) {
        host.redraw();
        return;
      }
      host.connect({ key, point: from }, { key: over, point: to });
    },
  };
}

function commitText({ host, style, nextId }: ToolContext, editor: Editor) {
  const text = editor.value.trimEnd();
  if (!text) {
    return;
  }
  const lines = text.split("\n");
  const color = style.stroke;
  host.commit(nextId(), (ctx) => {
    recordText(ctx, lines, { world: editor.world, color });
  });
  const more = lines.length > 1 ? ` and ${String(lines.length - 1)} more lines` : "";
  host.log(`text "${String(lines[0])}"${more}`);
}

function endsTyping(event: KeyboardEvent) {
  return event.key === "Escape" || (event.key === "Enter" && !event.shiftKey);
}

function text(context: ToolContext, screen: Point): ToolSession {
  const { host, style, place, done } = context;
  const input = host.text?.() ?? textSink();
  const editor = { world: place(screen), value: "", caret: 0 };
  const box = host.stage.getBoundingClientRect();
  let keep = true;
  input.take(
    "",
    { x: box.left + screen.x, y: box.top + screen.y },
    {
      onInput(value, caret) {
        editor.value = value;
        editor.caret = caret;
        host.redraw();
      },
      onKey(event) {
        if (!endsTyping(event)) {
          return false;
        }
        keep = event.key !== "Escape";
        input.release();
        return true;
      },
      onBlur() {
        done();
        if (keep) {
          commitText(context, editor);
        }
      },
    },
  );
  return {
    preview(overlay) {
      previewText(overlay, editor, style.stroke);
    },
    cancel() {
      input.release();
    },
  };
}

function shapeInterfaces(outline: Connectable["outline"]) {
  const data: Connectable = {
    outline,
    onDelete: "detach",
    ports: {
      top: { x: 0.5, y: 0 },
      right: { x: 1, y: 0.5 },
      bottom: { x: 0.5, y: 1 },
      left: { x: 0, y: 0.5 },
    },
  };
  return [{ ...CONNECTABLE, data }];
}

export const drawingPackages: readonly ToolPackage[] = [
  { id: "canvas-ir.pen", tools: [{ name: "pen", text: "Pen", key: "P", begin: pen }] },
  {
    id: "canvas-ir.shapes",
    tools: [
      {
        name: "rect",
        text: "Rectangle",
        key: "R",
        interfaces: shapeInterfaces("box"),
        begin: shapeTool(false),
      },
      {
        name: "ellipse",
        text: "Ellipse",
        key: "O",
        interfaces: shapeInterfaces("ellipse"),
        begin: shapeTool(true),
      },
    ],
  },
  {
    id: "canvas-ir.text",
    tools: [{ name: "text", text: "Text", key: "T", cursor: "text", begin: text }],
  },
  {
    id: "canvas-ir.connectors",
    tools: [{ name: "arrow", text: "Arrow", key: "A", overCards: true, begin: arrow }],
  },
];

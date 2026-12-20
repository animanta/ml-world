import { drawArrow } from "@canvas-ir/toolkit";
import { moveEntity } from "@canvas-ir/world-document";
import type { ElementEdit, ElementNode, MountContext } from "@canvas-ir/world-document";
import { RecordingContext, replayDocument } from "canvas-ir";
import type { IRDocument } from "canvas-ir";
import { graph, center, ends } from "./graph-network";
import type { Network } from "./graph-network";

function span(network: Network | undefined) {
  let width = 480;
  for (const { box } of network?.nodes.values() ?? []) {
    const x = Math.abs(box.x + box.width / 2 - center.x) + box.width / 2 + 24;
    const y = Math.abs(box.y + box.height / 2 - center.y) + box.height / 2 + 24;
    width = Math.max(width, x, y * 1.6);
  }
  return width;
}

export class GraphView {
  private readonly stop: () => void;

  private network: Network | undefined;

  private readonly half: number;

  constructor(private readonly context: MountContext) {
    const width = context.parameters.width;
    this.half = typeof width === "number" && width > 0 ? width / 2 : 210;
    this.network = graph(context.document.table());
    this.stop = context.document.subscribe(() => {
      this.network = graph(context.document.table());
      context.changed();
    });
  }

  space() {
    return { x: this.half, y: this.half / 1.6 };
  }

  private get writable() {
    return this.context.mode === "edit" && this.context.document.writable;
  }

  nodes(): ElementNode[] {
    const scale = this.half / span(this.network);
    const nodes: ElementNode[] = [];
    for (const { id, box } of this.network?.nodes.values() ?? []) {
      nodes.push({
        id,
        position: {
          x: (box.x + box.width / 2 - center.x) * scale,
          y: -(box.y + box.height / 2 - center.y) * scale,
        },
        extent: { x: (box.width * scale) / 2, y: (box.height * scale) / 2 },
        move: this.writable ? "within" : "fixed",
      });
    }
    return nodes;
  }

  draw() {
    const ctx = new RecordingContext();
    const { x, y } = this.space();
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-x, -y, x * 2, y * 2);
    const scale = this.half / span(this.network);
    const nodes = new Map<string, IRDocument>();
    if (this.network) {
      ctx.scale(scale, scale);
      ctx.translate(-center.x, -center.y);
      for (const link of this.network.links) {
        drawArrow(ctx, ends(this.network.nodes, link), link);
      }
      for (const item of this.network.nodes.values()) {
        const ink = new RecordingContext();
        replayDocument(ink, item.drawing, { view: { a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 } });
        nodes.set(item.id, ink.getDocument());
      }
    }
    return { space: ctx.getDocument(), nodes };
  }

  edit(edit: ElementEdit) {
    if (
      !this.writable ||
      edit.type !== "move" ||
      !this.nodes().some((node) => node.id === edit.node)
    ) {
      return { ok: false as const, reason: "Choose a writable graph node." };
    }
    const scale = this.half / span(this.network);
    const { x, y } = edit.to.position;
    return this.context.document.edit((builder) => {
      moveEntity(builder, edit.node, { x: center.x + x / scale, y: center.y - y / scale });
    });
  }

  dispose() {
    this.stop();
  }
}

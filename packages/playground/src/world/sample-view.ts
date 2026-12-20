import { machineName } from "./machine-sample";
import { GraphView } from "./graph-view";
import { RecordingContext, multiply, replayDocument } from "canvas-ir";
import type { Matrix2D, Point, WheelInput } from "canvas-ir";
import { worldSchema } from "@canvas-ir/world-document";
import type { ElementPackage, MountContext } from "@canvas-ir/world-document";
import { sampleSource } from "./sample-source";
import { tableView } from "./table-view";
import { samples } from "./desk-demos";
import type { sampleContent } from "./sample-content";

const stages = new Map([
  ["machine", machineName],
  ["ride", "Pelican Ride"],
  ["motion", "Motion take"],
]);

type Content = ReturnType<typeof sampleContent>;

// Full frame in demo pixels. Measuring a mount must not load a book or allocate a series.
function dimensions(name: string) {
  if (stages.has(name)) {
    return { width: 1120, height: 686 };
  }
  if (name === "physics") {
    return { width: 652, height: 532 };
  }
  if (name === "paint") {
    return { width: 782, height: 562 };
  }
  if (name === "points") {
    return { width: 1500, height: 480 };
  }
  if (name === "book" || name === "declaration") {
    return { width: 1180, height: 874 };
  }
  return { width: 1400, height: 886 };
}

const title = 46;

export class SampleView {
  private content?: Content;

  private readonly stop: () => void;

  private active = false;

  private started = false;

  private generation = 0;

  private message = "Loading…";

  private readonly scale: number;

  private readonly size: Point;

  private frame = 0;

  constructor(
    private readonly context: MountContext,
    private readonly name: string,
  ) {
    const { width, height } = dimensions(name);
    const span = context.parameters.width;
    this.scale = (typeof span === "number" && span > 0 ? span : 420) / width;
    this.size = { x: (width * this.scale) / 2, y: (height * this.scale) / 2 };
    this.stop = context.document.subscribe(() => {
      this.update();
      this.invalidate();
    });
    this.update();
  }

  private invalidate() {
    if (!this.frame) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.context.changed();
      });
    }
  }

  private update() {
    const available = !!sampleSource(this.context.document.table(), this.name);
    if (available) {
      this.content?.shared?.refresh();
    }
    if (!available) {
      this.release();
      this.message = "Sample unavailable";
    } else if (!this.active) {
      this.active = true;
      this.message = "Loading…";
    }
  }

  private async load(generation: number) {
    try {
      const { sampleContent } = await import("./sample-content");
      if (generation !== this.generation) {
        return;
      }
      this.content = sampleContent(
        this.name,
        () => {
          if (this.generation === generation) {
            this.invalidate();
          }
        },
        this.context,
      );
      this.content.shared?.refresh();
    } catch {
      this.message = "Could not open the sample";
    }
    if (generation === this.generation) {
      this.invalidate();
    }
  }

  space() {
    return this.size;
  }

  nodes() {
    return [];
  }

  private point(at: Point) {
    const bounds = this.content?.demo.bounds;
    const x = (at.x + this.size.x) / this.scale;
    const y = (this.size.y - at.y) / this.scale;
    return bounds && y > title ? { x: x + bounds.x, y: y + bounds.y } : undefined;
  }

  wheel(at: Point, input: WheelInput) {
    const point = this.point(at);
    if (!point || !this.content || input.metaKey) {
      return false;
    }
    if (input.ctrlKey && (this.name === "book" || this.name === "declaration")) {
      return false;
    }
    this.content.router.wheel({ ...input, ...point });
    return true;
  }

  click(at: Point) {
    const point = this.point(at);
    if (!point || !this.content) {
      return false;
    }
    const { router } = this.content;
    router.pointerDown(point);
    router.pointerUp(point);
    return true;
  }

  grab(at: Point) {
    const point = this.point(at);
    if (!point || !this.content) {
      return undefined;
    }
    if (this.content.physics) {
      const held = this.content.physics.grab(point, this.scale);
      return held
        ? {
            drag: (next: Point) => {
              held.drag({ x: next.x - at.x, y: next.y - at.y });
            },
            end: held.end,
          }
        : undefined;
    }
    const { router } = this.content;
    const generation = this.generation;
    let last = point;
    router.pointerDown(point);
    return {
      drag: (next: Point) => {
        if (this.generation === generation) {
          last = {
            x: point.x + (next.x - at.x) / this.scale,
            y: point.y - (next.y - at.y) / this.scale,
          };
          router.pointerMove(last);
        }
      },
      end: (cancelled = false) => {
        if (cancelled || generation !== this.generation) {
          router.pointerCancel();
        } else {
          router.pointerUp(last);
        }
      },
    };
  }

  paint(ctx: CanvasRenderingContext2D | RecordingContext, device: Matrix2D) {
    if (this.active && !this.started) {
      this.started = true;
      void this.load(this.generation);
    }
    const { x, y } = this.size;
    const scale = this.scale;
    const frame = multiply(device, { a: scale, b: 0, c: 0, d: scale, e: -x, f: -y });
    const width = (2 * x) / scale;
    ctx.save();
    ctx.setTransform(frame);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, (2 * y) / scale);
    ctx.fillStyle = "#183453";
    ctx.font = "600 19px system-ui";
    ctx.fillText(samples.get(this.name) ?? stages.get(this.name) ?? this.name, 16, 30);
    if (this.content) {
      this.drawBody(ctx, frame, this.content);
    } else {
      ctx.fillText(this.message, 16, 86);
    }
    ctx.restore();
  }

  private drawBody(
    ctx: CanvasRenderingContext2D | RecordingContext,
    frame: Matrix2D,
    content: Content,
  ) {
    content.flush();
    const { x, y, width, height } = content.demo.bounds;
    ctx.textAlign = "right";
    ctx.font = "17px system-ui";
    ctx.fillText("Drag title to move", width - 16, 30);
    ctx.beginPath();
    ctx.rect(0, title, width, height - title);
    ctx.clip();
    const view = multiply(frame, { a: 1, b: 0, c: 0, d: 1, e: -x, f: -y });
    replayDocument(ctx, content.scene.document, { view, images: content.images.resolve });
  }

  draw() {
    const ctx = new RecordingContext({ captureSource: false });
    this.paint(ctx, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
    return { space: ctx.getDocument() };
  }

  edit() {
    return { ok: false as const, reason: "Navigation stays local to this view." };
  }

  private release() {
    this.generation++;
    this.active = false;
    this.started = false;
    this.content?.demo.close();
    delete this.content;
  }

  dispose() {
    this.stop();
    this.release();
    if (this.frame) {
      cancelAnimationFrame(this.frame);
    }
  }
}

function view(name: string): ElementPackage {
  return {
    declaration: {
      name: "canvas-ir." + name + "-view",
      declaration: "1.0.0",
      implementation: "1.0.0",
      properties: {
        type: "object",
        properties: {
          width: { type: "number", exclusiveMinimum: 0 },
          deskScale: { type: "number" },
        },
        required: ["width"],
        additionalProperties: false,
      },
    },
    formats: [worldSchema.id],
    modes: ["edit", "present"],
    mount: (context) => (name === "graph" ? new GraphView(context) : new SampleView(context, name)),
  };
}

export const sampleViews = new Map<string, ElementPackage>(
  [...samples.keys(), "graph", ...stages.keys()].map((name) => [
    name,
    name === "table" ? tableView : view(name),
  ]),
);

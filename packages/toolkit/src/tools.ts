import type { Matrix2D, Point } from "canvas-ir";
import { previewMark } from "./tool-drawing";
import type { Style } from "./tool-drawing";
import { drawingPackages } from "./drawing-tools";
import { toolCatalog } from "./tool-package";
import type { ToolHost, ToolName, ToolPackage, ToolSession } from "./tool-package";

export type { Style } from "./tool-drawing";

export { drawingPackages } from "./drawing-tools";

export type {
  ToolHost,
  ToolName,
  ToolPackage,
  ToolContext,
  CreationTool,
  ToolSession,
} from "./tool-package";

let count = 0;

export class Tools {
  current: ToolName = "select";

  readonly style: Style = { fill: "#fde68a", stroke: "#1f2937", lineWidth: 3 };

  mark: { point: Point; kind: string } | null = null;

  private active: ToolSession | undefined;

  private readonly catalog;

  constructor(
    private readonly host: ToolHost,
    packages: readonly ToolPackage[] = drawingPackages,
  ) {
    this.catalog = toolCatalog(packages);
  }

  get entries() {
    return this.catalog.entries;
  }

  get overCards() {
    return this.catalog.tools.get(this.current)?.overCards ?? false;
  }

  get interfaces() {
    return this.catalog.tools.get(this.current)?.interfaces;
  }

  get cursor() {
    const tool = this.catalog.tools.get(this.current);
    return tool ? (tool.cursor ?? "crosshair") : "";
  }

  shortcut(key: string) {
    return this.catalog.shortcuts.get(key.toLowerCase());
  }

  get drawing(): boolean {
    return !!this.active?.finish;
  }

  down(screen: Point, shift: boolean): boolean {
    const tool = this.catalog.tools.get(this.current);
    if (!tool) {
      return false;
    }
    this.cancel();
    const lifetime = { ended: false };
    const session = tool.begin(
      {
        host: this.host,
        style: this.style,
        place: (at) => this.place(at),
        nextId: () => `drawn-${tool.name}-${Date.now().toString(36)}-${String(count++)}`,
        done: () => {
          lifetime.ended = true;
          if (this.active && this.active === session) {
            this.active = undefined;
            this.mark = null;
            this.host.redraw();
          }
        },
      },
      screen,
      shift,
    );
    this.active = lifetime.ended ? undefined : session;
    this.host.redraw();
    return true;
  }

  move(screen: Point, shift: boolean): void {
    if (!this.drawing) {
      return;
    }
    this.mark = null;
    this.active?.move?.(screen, shift);
    this.host.redraw();
  }

  up(): void {
    const session = this.active;
    if (session?.finish) {
      this.active = undefined;
      this.mark = null;
      session.finish();
    }
  }

  preview(ctx: CanvasRenderingContext2D, device: Matrix2D, dpr: number): void {
    const overlay = { ctx, device, dpr };
    this.active?.preview?.(overlay);
    if (this.mark) {
      previewMark(overlay, this.mark.point);
    }
  }

  cancel(): void {
    this.active?.cancel?.();
    this.active = undefined;
    this.mark = null;
  }

  private place(screen: Point): Point {
    const world = this.host.toWorld(screen);
    this.mark = this.host.snap(world);
    return this.mark?.point ?? world;
  }
}

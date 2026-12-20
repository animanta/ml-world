import type { InterfaceOffer } from "./connectable";
import type { TextInput } from "./controls";
import type { JsonValue, Point, RecordingContextOptions, Scene, RecordingContext } from "canvas-ir";
import type { Overlay, Style } from "./tool-drawing";

export type ToolName = string;

export interface ToolEntry {
  readonly name: ToolName;
  readonly text: string;
  readonly key: string;
}

export interface ToolHost {
  readonly scene: () => Scene;
  readonly toWorld: (screen: Point) => Point;
  /** World units per screen pixel, for tolerances that should feel the same at any zoom. */
  readonly pixel: () => number;
  /** A snapped point near `world`, or null; `kind` is shown on the board. */
  readonly snap: (world: Point) => { point: Point; kind: string } | null;
  /** What an arrow's end would hold at a point on the screen, by the key the board knows it by; null over empty board. */
  readonly keyAt: (screen: Point) => string | null;
  /** The box of what a key names, to show what an arrow's end will hold. */
  readonly boxOf: (key: string) => { x: number; y: number; width: number; height: number } | null;
  /** Puts an arrow on the board, its ends held on to what they were drawn from and to, or loose. */
  readonly connect: (
    from: { key: string | null; point: Point },
    to: { key: string | null; point: Point },
  ) => void;
  /** Records or replaces one drawing and its package state. */
  readonly commit: (
    id: string,
    draw: (ctx: RecordingContext) => void,
    meta?: Record<string, JsonValue>,
  ) => void;
  readonly recorder: RecordingContextOptions;
  readonly stage: HTMLElement;
  readonly redraw: () => void;
  /** Where the text tool takes typing from. Default the shared `textSink()`. */
  readonly text?: () => TextInput;
  readonly log: (line: string) => void;
}

export interface ToolContext {
  readonly host: ToolHost;
  readonly style: Style;
  readonly place: (screen: Point) => Point;
  readonly nextId: () => string;
  /** End an editor on blur, including when another tool is selected. */
  readonly done: () => void;
}

export interface ToolSession {
  move?(screen: Point, shift: boolean): void;
  preview?(overlay: Overlay): void;
  /** Drag tools finish on pointer up. Editors stay active until done(). */
  finish?(): void;
  cancel?(): void;
}

export interface CreationTool extends ToolEntry {
  readonly interfaces?: readonly InterfaceOffer[];
  readonly cursor?: string;
  readonly overCards?: boolean;
  begin(context: ToolContext, screen: Point, shift: boolean): ToolSession;
}

export interface ToolPackage {
  readonly id: string;
  readonly tools: readonly CreationTool[];
}

const select: ToolEntry = { name: "select", text: "Select", key: "V" };

/** One catalog per board. Selection belongs to the host. */
export function toolCatalog(packages: readonly ToolPackage[]) {
  const entries: ToolEntry[] = [select];
  const shortcuts = new Map([[select.key.toLowerCase(), select.name]]);
  const tools = new Map<string, CreationTool>();
  const ids = new Set<string>();
  for (const pack of packages) {
    if (!pack.id || ids.has(pack.id)) {
      throw new Error("Duplicate or empty tool package ID");
    }
    ids.add(pack.id);
    for (const tool of pack.tools) {
      const key = tool.key.toLowerCase();
      validate(tool, tools, shortcuts);
      tools.set(tool.name, tool);
      shortcuts.set(key, tool.name);
      entries.push({ name: tool.name, text: tool.text, key: tool.key });
    }
  }
  return { entries, tools, shortcuts };
}

function validate(
  tool: CreationTool,
  tools: Map<string, CreationTool>,
  shortcuts: Map<string, string>,
) {
  if (!tool.name || tool.name === select.name || tools.has(tool.name)) {
    throw new Error("Invalid or duplicate tool name: " + tool.name);
  }
  if (tool.key.length !== 1 || shortcuts.has(tool.key.toLowerCase())) {
    throw new Error("Invalid or duplicate tool key: " + tool.key);
  }
}

import { projectWorld } from "@canvas-ir/world-document";
import type { ShellWorldAuthoring } from "./shell-authoring";
import type { OpeningChannel } from "./shell-sdk";
import { savedPreview } from "./shell-preview";

/** One channel for the whole frame, even when switching from board to room. */
export class WorldOpening {
  private closed = false;

  private shown = false;

  private timer?: ReturnType<typeof setTimeout>;

  private authoring?: ShellWorldAuthoring;

  constructor(private readonly channel: OpeningChannel) {}

  ready(): void {
    if (this.shown || this.closed) {
      return;
    }
    this.shown = true;
    this.channel.visible();
    this.channel.interactive();
    this.schedule();
  }

  watch(authoring: ShellWorldAuthoring): void {
    if (this.closed) {
      return;
    }
    this.authoring = authoring;
    authoring.savedChanged = () => {
      this.schedule();
    };
    this.schedule();
  }

  private schedule(): void {
    const source = this.authoring;
    if (!this.shown || !source) {
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const { revision, table } = source.saved;
      const world = projectWorld(table);
      if (world.ok) {
        this.channel.preview(savedPreview(world.value, revision));
      }
    }, 600);
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    if (this.authoring) {
      this.authoring.savedChanged = undefined;
    }
    this.channel.close();
  }
}

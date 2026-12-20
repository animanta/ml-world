import { place } from "@canvas-ir/world-example/room-babylon";
import type { Scene } from "@babylonjs/core/scene";
import type { savedScreen } from "./screen-source";
import { surface } from "./screen-surface";
import { ScreenVideo } from "./screen-video";

type Saved = NonNullable<ReturnType<typeof savedScreen>>;

export class ScreenPlayer {
  private display: ReturnType<typeof surface> | undefined;

  private source: ScreenVideo | undefined;

  private ready = false;

  private shown = -1;

  constructor(
    private readonly scene: Scene,
    private readonly status: HTMLElement,
  ) {
    scene.onBeforeRenderObservable.add(() => {
      this.paint();
    });
  }

  get video() {
    return this.ready ? this.source?.video : undefined;
  }

  private paint() {
    const video = this.video;
    if (video && !video.seeking && video.readyState >= 2 && video.currentTime !== this.shown) {
      this.display?.draw(video);
      this.shown = video.currentTime;
    }
  }

  clear() {
    this.source?.dispose();
    this.source = undefined;
    this.ready = false;
    this.shown = -1;
    this.display?.plane.dispose(false, true);
    this.display = undefined;
  }

  private lost(source: ScreenVideo) {
    if (source !== this.source) {
      return;
    }
    this.source = undefined;
    this.ready = false;
    source.dispose();
    this.status.textContent = "Movie unavailable";
    this.display?.draw("Movie unavailable");
  }

  update(saved: Saved | undefined) {
    if (
      saved &&
      this.display &&
      this.source?.file.fileId === saved.file.fileId &&
      this.source.file.sha256 === saved.file.sha256
    ) {
      place(this.display.plane, saved.entity);
      return;
    }
    this.clear();
    if (!saved) {
      this.status.textContent = "";
      return;
    }
    this.display = surface(this.scene, saved.entity);
    this.status.textContent = "Loading movie…";
    const source = new ScreenVideo(saved.file);
    this.source = source;
    void this.start(source).catch(() => {
      this.lost(source);
    });
  }

  private async start(source: ScreenVideo) {
    await source.open();
    await source.authorize();
    if (source !== this.source) {
      return;
    }
    source.watch(() => {
      this.lost(source);
    });
    this.ready = true;
    this.status.textContent = "Ready";
    this.paint();
  }

  recheck() {
    const source = this.source;
    if (source && this.ready) {
      void this.check(source).catch(() => {});
    }
  }

  async play() {
    const source = this.current();
    await this.check(source);
    await source.video.play();
  }

  private current() {
    if (!this.source || !this.ready) {
      throw new Error("Wait for an accessible movie before rendering.");
    }
    return this.source;
  }

  private async check(source: ScreenVideo) {
    try {
      await source.authorize();
    } catch (error) {
      this.lost(source);
      throw error;
    }
  }

  // Camera time maps to the looping movie independently of the viewer's playhead.
  capture() {
    if (!this.display) {
      return undefined;
    }
    const source = this.current();
    const { video } = source;
    const time = video.currentTime;
    const resume = !video.paused;
    video.pause();
    return {
      verify: () => this.check(source),
      draw: async (at: number) => {
        await source.seek((at / 1000) % video.duration);
        this.paint();
      },
      restore: () => {
        if (this.source === source) {
          video.currentTime = time;
          if (resume) {
            void this.play().catch(() => {});
          }
        }
      },
    };
  }
}

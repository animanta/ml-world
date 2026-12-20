import { digestOf } from "@canvas-ir/world-document";
import { received } from "./shell-handoff";
import type { Material } from "./shell-sdk";
import { materialDigest } from "./room-performers";
import { checkMovie } from "./screen-source";

interface Reader {
  readRetainedMedia(request: {
    fileId: string;
    offset: number;
    length: number;
  }): Promise<{ size: number; mediaType: string; bytes: Uint8Array }>;
}

async function read(file: Material, signal: AbortSignal) {
  checkMovie(file);
  const { sdk, connection } = received();
  const stream = sdk.streamMaterialFile(connection, file, signal);
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  signal.throwIfAborted();
  if (data.length !== file.size || (await digestOf(data)) !== materialDigest(file)) {
    throw new Error("Movie version changed");
  }
  return new Blob([data], { type: file.mediaType });
}

function wait(video: HTMLVideoElement, event: string, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(fail, 20000);
    function finish() {
      clearTimeout(timer);
      controller.abort();
    }
    function fail() {
      finish();
      reject(new Error("Movie frame unavailable"));
    }
    const options = { signal: controller.signal };
    signal.addEventListener("abort", fail, options);
    video.addEventListener("error", fail, options);
    video.addEventListener(
      event,
      () => {
        finish();
        resolve();
      },
      options,
    );
  });
}

export class ScreenVideo {
  readonly video = document.createElement("video");

  private readonly lifetime = new AbortController();

  private url = "";

  private timer = 0;

  private pending: Promise<void> | undefined;

  constructor(readonly file: Material) {
    this.video.muted = true;
    this.video.loop = true;
    this.video.playsInline = true;
    this.video.preload = "auto";
  }

  async open() {
    const { signal } = this.lifetime;
    const blob = await read(this.file, signal);
    signal.throwIfAborted();
    this.url = URL.createObjectURL(blob);
    this.video.src = this.url;
    await wait(this.video, "loadeddata", signal);
    if (
      !this.video.videoWidth ||
      !Number.isFinite(this.video.duration) ||
      this.video.duration <= 0
    ) {
      throw new Error("Choose a playable MP4");
    }
  }

  watch(lost: () => void) {
    this.video.onerror = lost;
    // Keep paused frames under the same access checks. Fail closed on a stalled port.
    let waiting = false;
    this.timer = window.setInterval(() => {
      if (waiting) {
        lost();
        return;
      }
      waiting = true;
      void this.authorize().then(() => {
        waiting = false;
      }, lost);
    }, 5000);
  }

  authorize() {
    this.pending ??= this.check().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async check() {
    const { signal } = this.lifetime;
    signal.throwIfAborted();
    const { fileId, mediaType, size } = this.file;
    const reader = received().connection as Reader;
    const chunk = await reader.readRetainedMedia({ fileId, offset: 0, length: 1 });
    signal.throwIfAborted();
    if (chunk.mediaType !== mediaType || chunk.size !== size || chunk.bytes.length !== 1) {
      throw new Error("Movie unavailable");
    }
  }

  async seek(seconds: number) {
    const { signal } = this.lifetime;
    signal.throwIfAborted();
    const video = this.video;
    if (video.currentTime !== seconds || video.seeking) {
      video.currentTime = seconds;
      await wait(video, "seeked", signal);
    }
    signal.throwIfAborted();
  }

  dispose() {
    this.lifetime.abort();
    clearInterval(this.timer);
    this.video.onerror = null;
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    if (this.url) {
      URL.revokeObjectURL(this.url);
    }
  }
}

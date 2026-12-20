// Loaded only when making a movie. Sample the authored clock even when the
// browser takes longer than a frame interval to render or encode a frame.
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality } from "mediabunny";

interface Render {
  canvas: HTMLCanvasElement;
  startMs: number;
  endMs: number;
  frame: (time: number) => Promise<void>;
}

function scaled(source: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 960 / Math.max(source.width, source.height));
  canvas.width = 2 * Math.round((source.width * scale) / 2);
  canvas.height = 2 * Math.round((source.height * scale) / 2);
  return canvas;
}

export async function encodeMovie(render: Render) {
  const canvas = scaled(render.canvas);
  const { width, height } = canvas;
  const context = canvas.getContext("2d");
  if (!context || typeof VideoEncoder === "undefined") {
    throw new Error("This browser cannot encode video. Try a browser with WebCodecs.");
  }
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", quality: new Quality("high") });
  output.addVideoTrack(video);
  const duration = render.endMs - render.startMs;
  const frames = Math.ceil(duration / 50);
  try {
    await output.start();
    for (let index = 0; index < frames; index++) {
      const elapsed = index * 50;
      await render.frame(render.startMs + elapsed);
      context.drawImage(render.canvas, 0, 0, width, height);
      await video.add(elapsed / 1000, Math.min(50, duration - elapsed) / 1000);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await output.finalize();
  } finally {
    if (output.state === "started") {
      await output.cancel();
    }
  }
  const data = output.target.buffer;
  if (!data) {
    throw new Error("No movie was encoded.");
  }
  return { bytes: new Uint8Array(data), width, height, frames };
}

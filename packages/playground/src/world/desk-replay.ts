import type { Board } from "@canvas-ir/toolkit";
import type { Matrix2D } from "canvas-ir";
import { intrinsics, onTable } from "../ar/geometry";
import type { Pose } from "../ar/geometry";

/** One desk pixel represents a millimetre. Keep the text upright as the phone tilts. */
export function deskView(pose: Pose, width: number, height: number): Matrix2D | undefined {
  const camera = intrinsics(width, height, 60);
  const at = onTable(pose, camera, { x: camera.cx, y: camera.cy });
  const side = onTable(pose, camera, { x: camera.cx + 1, y: camera.cy });
  if (!at || !side) {
    return undefined;
  }
  const zoom = 0.001 / Math.hypot(side[0] - at[0], side[2] - at[2]);
  if (!Number.isFinite(zoom) || zoom < 0.05 || zoom > 20) {
    return undefined;
  }
  return {
    a: zoom,
    b: 0,
    c: 0,
    d: zoom,
    e: camera.cx - (336 + at[0] * 1000) * zoom,
    f: camera.cy - (185 + at[2] * 1000) * zoom,
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function vector(value: unknown, size: number): value is number[] {
  return Array.isArray(value) && value.length === size && value.every(Number.isFinite);
}

function tracked(data: unknown): Pose | undefined {
  if (!record(data) || data.trackingState !== "tracked" || !record(data.rawFit)) {
    return undefined;
  }
  const pose = data.rawFit.pose;
  if (!record(pose) || !vector(pose.r, 9) || !vector(pose.t, 3)) {
    return undefined;
  }
  return { r: pose.r, t: pose.t as Pose["t"] };
}

export function deskFrames(input: unknown) {
  if (!record(input) || !Array.isArray(input.events)) {
    return [];
  }
  return input.events.flatMap((event: unknown) =>
    record(event) && event.kind === "frame" ? [tracked(event.data)] : [],
  );
}

function example(x: number, height: number): Pose {
  return { r: [1, 0, 0, 0, 0, 1, 0, -1, 0], t: [-x, 0, height] };
}

function traces(load: (poses: (Pose | undefined)[]) => void, status: HTMLElement) {
  const file = document.createElement("input");
  file.type = "file";
  file.accept = ".json";
  file.setAttribute("aria-label", "AR trace");
  file.addEventListener("change", () => {
    const trace = file.files?.[0];
    if (!trace) {
      return;
    }
    void trace
      .text()
      .then((text) => {
        const frames = deskFrames(JSON.parse(text));
        if (!frames.some(Boolean)) {
          throw new Error("Missing poses");
        }
        load(frames);
      })
      .catch(() => {
        status.textContent = "Choose an AR trace with tracked frames.";
      });
  });
  return file;
}

/** Opt-in replay on the public two-area desk. No camera or layout writes. */
export function deskReplay(board: Board) {
  let poses = exampleFrames();
  let previous: Matrix2D | undefined;
  const { step, back, status } = controls();
  let index = 0;
  step.addEventListener("click", () => {
    board.stopFlight();
    previous ??= board.view;
    const pose = poses[index];
    const view = pose && deskView(pose, innerWidth, innerHeight);
    status.textContent = view
      ? `Pose ${String(index + 1)} / ${String(poses.length)}`
      : "Tracking lost · view held";
    if (view) {
      board.setView(view);
    }
    index = (index + 1) % poses.length;
  });
  back.addEventListener("click", () => {
    board.stopFlight();
    if (previous) {
      board.setView(previous);
    }
    previous = undefined;
    index = 0;
    status.textContent = "2D desk";
  });
  const file = traces((frames) => {
    poses = frames;
    index = 0;
    status.textContent = "Trace loaded";
  }, status);
  const bar = document.createElement("div");
  bar.append(step, back, status, file);
  document.getElementById("desk-controls")?.append(bar);
}

function exampleFrames() {
  return [
    example(0, 0.75),
    example(-0.176, 0.36),
    undefined,
    example(0.176, 0.36),
    example(0, 0.75),
  ];
}

function controls() {
  const step = document.createElement("button");
  step.textContent = "Next pose";
  const back = document.createElement("button");
  back.textContent = "Return to 2D";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.textContent = "Simulated poses";
  return { step, back, status };
}

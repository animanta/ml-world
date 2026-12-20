import { zipSync } from "fflate";
import type { RoomView } from "./room-view";
import type { RoomStage } from "./room-stage";
import type { Shot } from "./camera-take";
import { roles, savedPerformance } from "./room-performers";
import { readRecording } from "./room-stage";
import { received } from "./shell-handoff";
import { interval, shotManifest } from "./shot-manifest";

export interface Director {
  view: RoomView;
  stage: RoomStage;
  selected: () => Shot | undefined;
}

function mountedViews(stage: RoomStage) {
  if (!received().authoring.world.documents.size) {
    return undefined;
  }
  if (!stage.mounts) {
    throw new Error("Open all mounted documents before rendering.");
  }
  return stage.mounts.render();
}

function selection(director: Director, range: ReturnType<typeof interval>) {
  const { authoring } = received();
  const shot = director.selected();
  if (!shot || director.view.walking || director.view.playing) {
    throw new Error("Stop walking and physics, then select a saved camera.");
  }
  const { world, table } = authoring;
  const performers = roles.flatMap((role) => savedPerformance(table, world, role) ?? []);
  if (!performers.length || !director.stage.length) {
    throw new Error("Wait for both selected recordings to load.");
  }
  const source = authoring.shotSource;
  return { ...range, shot, source, performers, ...surfaces(director.stage) };
}

function surfaces(stage: RoomStage) {
  const panels = mountedViews(stage);
  try {
    const screen = stage.cinema.capture();
    return { panels, screen, mounts: panels?.pins };
  } catch (error) {
    panels?.dispose();
    throw error;
  }
}

function verify(director: Director, selected: ReturnType<typeof selection>, signal: AbortSignal) {
  signal.throwIfAborted();
  selected.panels?.verify();
  const { authoring } = received();
  if (
    document.hidden ||
    director.selected() !== selected.shot ||
    authoring.shotSource.sourceRevision !== selected.source.sourceRevision ||
    !director.stage.length ||
    director.stage.playing
  ) {
    throw new Error("The scene or camera changed. Render again.");
  }
}

async function encode(
  director: Director,
  selected: ReturnType<typeof selection>,
  { progress, signal }: { progress: HTMLElement; signal: AbortSignal },
) {
  const { view, stage } = director;
  const { width, height } = view.element;
  const { encodeMovie } = await import("./movie-encoder");
  for (const { file } of selected.performers) {
    await readRecording(file, signal);
  }
  await selected.screen?.verify();
  const movie = await encodeMovie({
    ...selected,
    canvas: view.element,
    async frame(at) {
      await selected.screen?.draw(at);
      verify(director, selected, signal);
      if (view.element.width !== width || view.element.height !== height) {
        throw new Error("Room size changed. Render again.");
      }
      stage.seekTo(at);
      selected.panels?.draw(at);
      view.scene.render();
      progress.textContent =
        "Rendering " +
        Math.round(
          (100 * (at - selected.startMs)) / (selected.endMs - selected.startMs),
        ).toString() +
        "%";
    },
  });
  verify(director, selected, signal);
  const meta = await shotManifest(selected, movie.bytes);
  const { bytes, ...size } = movie;
  return { bytes, manifest: { ...meta, ...size, mediaType: "video/mp4", filename: "shot.mp4" } };
}

async function renderShot(
  director: Director,
  range: ReturnType<typeof interval>,
  progress: HTMLElement,
) {
  const selected = selection(director, range);
  const { stage } = director;
  const time = stage.elapsed;
  const playing = stage.playing;
  const controller = new AbortController();
  const cancel = () => {
    controller.abort();
  };
  document.addEventListener("visibilitychange", cancel);
  progress.addEventListener("cancel", cancel);
  stage.playing = false;
  try {
    const result = await encode(director, selected, { progress, signal: controller.signal });
    verify(director, selected, controller.signal);
    const check = selected.screen?.verify;
    await check?.();
    verify(director, selected, controller.signal);
    return { ...result, verify: selected.panels?.verify, check };
  } catch (error) {
    // A cancelled SDK stream can surface as a generic fetch failure.
    controller.signal.throwIfAborted();
    throw error;
  } finally {
    document.removeEventListener("visibilitychange", cancel);
    progress.removeEventListener("cancel", cancel);
    stage.seekTo(time);
    stage.playing = playing;
    selected.screen?.restore();
    selected.panels?.dispose();
  }
}

type Rendered = Awaited<ReturnType<typeof renderShot>>;

async function save(movie: Rendered, bundle: boolean, status: HTMLElement) {
  try {
    await movie.check?.();
    movie.verify?.();
  } catch (error) {
    status.textContent = message(error);
    return;
  }
  const { sdk, parentOrigin } = received();
  const name = "World-" + movie.manifest.renditionId.slice(0, 12);
  const filename = name + (bundle ? ".zip" : ".mp4");
  const mediaType = bundle ? "application/zip" : "video/mp4";
  const data = bundle
    ? zipSync(
        {
          "shot.mp4": movie.bytes,
          "shot.json": new TextEncoder().encode(JSON.stringify(movie.manifest, null, 2)),
        },
        { level: 0 },
      )
    : movie.bytes;
  const bytes = new Blob([new Uint8Array(data)], { type: mediaType });
  void sdk.saveFile({ parentOrigin, filename, mediaType, bytes }).then((result) => {
    status.textContent = "Download " + result.status;
  });
}

function field(label: string, value: string) {
  const input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.step = "0.001";
  input.value = value;
  input.setAttribute("aria-label", label);
  return input;
}

function action(title: string, run: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = title;
  button.onclick = run;
  return button;
}

function showProgress(status: HTMLElement) {
  const modal = document.createElement("dialog");
  const cancel = action("Cancel", () => {
    status.dispatchEvent(new Event("cancel"));
  });
  modal.oncancel = () => {
    cancel.click();
  };
  modal.append(status, cancel);
  document.body.append(modal);
  modal.showModal();
  status.textContent = "Checking recordings…";
  return modal;
}

function showDownloads(downloads: HTMLElement, movie: Rendered, status: HTMLElement) {
  const { cameraId, startMs, endMs } = movie.manifest;
  status.textContent = "Ready";
  downloads.append(cameraId + " · " + String(startMs / 1000) + "–" + String(endMs / 1000) + " s");
  downloads.append(
    action("MP4", () => {
      void save(movie, false, status);
    }),
    action("MP4 + shot data", () => {
      void save(movie, true, status);
    }),
    action("Discard", () => {
      downloads.replaceChildren();
      downloads.hidden = true;
      status.textContent = "";
    }),
  );
  downloads.hidden = false;
}

function message(error: unknown) {
  if (error instanceof DOMException && error.name === "AbortError") {
    return "Render cancelled";
  }
  return error instanceof Error ? error.message : "Could not render";
}

export function moviePanel(director: Director) {
  const row = document.createElement("div");
  const start = field("Start seconds", "0");
  const end = field("End seconds", "");
  end.placeholder = "End";
  const status = document.createElement("output");
  const downloads = document.createElement("div");
  const render = action("Render MP4", () => {
    downloads.replaceChildren();
    downloads.hidden = true;
    void run();
  });
  async function run() {
    const modal = showProgress(status);
    try {
      const last = end.value === "" ? director.stage.length / 1000 : end.valueAsNumber;
      const range = interval(start.valueAsNumber, last, director.stage.length);
      const movie = await renderShot(director, range, status);
      showDownloads(downloads, movie, status);
    } catch (error) {
      status.textContent = message(error);
    } finally {
      modal.close();
      modal.remove();
      row.append(status);
    }
  }
  row.append("Seconds", start, end, render, status);
  downloads.hidden = true;
  return [row, downloads];
}

import { received } from "./shell-handoff";
import type { HandOff } from "./shell-handoff";
import { Navigation } from "./shell-navigation";
import type { Selection } from "./shell-sdk";

interface Surface {
  canvas(): HTMLCanvasElement | null;
  preview?(image: HTMLImageElement): () => void;
}

function button(text: string, run: () => void) {
  const made = document.createElement("button");
  made.type = "button";
  made.textContent = text;
  made.onclick = run;
  return made;
}

function entryName(host: HandOff, panel: HTMLElement, status: HTMLElement) {
  const name = document.createElement("input");
  name.setAttribute("aria-label", "Materials name");
  let revision = 0;
  const rename = button("Rename", () => {
    void channel.rename(name.value, revision).then((result) => {
      status.textContent = result;
    });
  });
  const channel = host.sdk.connectEntryName({
    parentOrigin: host.parentOrigin,
    changed(entry) {
      revision = entry.revision;
      name.value = entry.name ?? "";
      name.readOnly = rename.hidden = !entry.canRename;
      name.hidden = false;
      document.title = entry.name ?? "World";
    },
  });
  name.hidden = rename.hidden = true;
  panel.append(name, rename);
  return channel;
}

class Preview {
  private loading?: AbortController;

  private release = () => {};

  constructor(
    private readonly panel: HTMLDetailsElement,
    private readonly status: HTMLElement,
  ) {}

  clear() {
    this.loading?.abort();
    this.release();
    this.release = () => {};
  }

  async show(selection: Selection, surface: Surface) {
    this.panel.open = true;
    if (selection.status !== "selected") {
      this.status.textContent = selection.status;
      return;
    }
    this.loading?.abort();
    const controller = new AbortController();
    this.loading = controller;
    const { sdk, connection } = received();
    const { file } = selection;
    this.status.textContent = "Loading preview…";
    let url = "";
    try {
      const stream = sdk.streamMaterialFile(connection, file, controller.signal);
      const blob = await new Response(stream, {
        headers: { "Content-Type": file.mediaType },
      }).blob();
      controller.signal.throwIfAborted();
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.alt = "Temporary texture preview";
      image.src = url;
      await image.decode();
      controller.signal.throwIfAborted();
      this.release();
      this.display(image, surface);
    } catch {
      if (!controller.signal.aborted) {
        this.status.textContent = "Cannot read this image. Check access or choose another.";
      }
    } finally {
      if (url) {
        URL.revokeObjectURL(url);
      }
    }
  }

  private display(image: HTMLImageElement, surface: Surface) {
    const restore = surface.preview?.(image);
    const close = button("Clear preview", () => {
      this.clear();
      this.status.textContent = "";
    });
    this.panel.append(image, close);
    this.release = () => {
      restore?.();
      image.remove();
      close.remove();
    };
    this.status.textContent = "Temporary preview · not saved";
  }
}

function materials(panel: HTMLDetailsElement, status: HTMLElement, surface: () => Surface) {
  const { sdk, parentOrigin, authoring } = received();
  if (!authoring.writable) {
    return () => {};
  }
  const preview = new Preview(panel, status);
  const options = { parentOrigin, accept: ["image/png", "image/jpeg", "image/webp"] };
  let active = true;
  const show = (selection: Selection) => (active ? preview.show(selection, surface()) : undefined);
  const stop = sdk.onMaterialFileDrop(options, (selection) => {
    void show(selection);
  });
  const choose = button("Preview texture", () => {
    void sdk.chooseMaterialFile(options).then(show);
  });
  panel.append(choose);
  return () => {
    active = false;
    choose.remove();
    stop();
    preview.clear();
  };
}

function snapshot(panel: HTMLElement, status: HTMLElement, surface: () => Surface) {
  const { sdk, parentOrigin } = received();
  const save = button("Download PNG", () => {
    if (!png) {
      return;
    }
    void sdk
      .saveFile({ parentOrigin, bytes: png, filename: "World.png", mediaType: "image/png" })
      .then(({ status: result }) => {
        status.textContent = result === "started" ? "Download started" : result;
        save.hidden = true;
        png = null;
      });
  });
  let png: Blob | null = null;
  save.hidden = true;
  const prepare = button("Capture PNG", () => {
    const canvas = surface().canvas();
    if (!canvas) {
      return;
    }
    prepare.disabled = save.hidden = true;
    status.textContent = "Capturing…";
    try {
      canvas.toBlob((blob) => {
        png = blob;
        prepare.disabled = false;
        save.hidden = !blob;
        status.textContent = blob ? "Snapshot ready" : "Capture failed";
      }, "image/png");
    } catch {
      prepare.disabled = false;
      status.textContent = "Capture unavailable";
    }
  });
  panel.append(prepare, save);
}

class Tools {
  readonly navigation;

  private readonly status = document.createElement("output");

  private readonly panel = document.createElement("details");

  private surface: Surface = { canvas: () => null };

  private stop = () => {};

  constructor() {
    const host = received();
    this.navigation = new Navigation(host.sdk, host.parentOrigin);
    const summary = document.createElement("summary");
    summary.textContent = "World";
    const status = this.status;
    this.panel.className = "world-tools";
    this.panel.append(summary);
    const name = entryName(host, this.panel, status);
    this.panel.append(status);
    window.addEventListener(
      "pagehide",
      () => {
        this.stop();
        name.dispose();
        this.navigation.dispose();
      },
      { once: true },
    );
  }

  attach(surface: Surface) {
    this.stop();
    this.surface = surface;
    const status = this.status;
    status.textContent = "";
    const actions = document.createElement("div");
    snapshot(actions, status, () => this.surface);
    this.panel.append(actions);
    const clear = materials(this.panel, status, () => this.surface);
    this.stop = () => {
      clear();
      actions.remove();
    };
    document.body.append(this.panel);
    return this.navigation;
  }
}

export const tools = new Tools();

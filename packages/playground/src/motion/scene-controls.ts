// Save scene and Open scene on the motion lab: the character shown, the take it
// plays and whether the face is driven, as a World file that refers to the
// take by name and digest (scene-file.ts). Saving writes the scene and the take
// beside it; opening takes both files, checks the take, and shows the scene.
import { materialTake } from "./material-take";
import { loadTake } from "@canvas-ir/motion";
import type { Take } from "@canvas-ir/motion";
import type { PartnerView } from "./partner";
import { loadTakeFile, motionSceneSource, readMotionScene, takeFile } from "./scene-file";
import type { Figure, MotionScene } from "./scene-file";

/** What the page gives the controls. */
export interface SceneHost {
  /** The take open now, as its name and its saved text, if any. */
  take(): { readonly name: string; readonly text: string } | null;
  figure(): Figure;
  setFigure(figure: Figure): void;
  readonly height: HTMLInputElement;
  readonly face: HTMLInputElement;
  /** Opens a take from its saved text, with its video when one was chosen. */
  openTake(take: Take, video: File | null): void;
  readonly partner: PartnerView;
  current(): Take | null;
  refresh(): void;
  frame(): void;
  download(blob: Blob, name: string): void;
  /** Says what happened, or why a scene could not be opened. */
  tell(text: string): void;
}

function fileName(name: string): string {
  return name.replace(/[^\w.-]+/g, "-");
}

function faceSource(recorded: boolean) {
  return recorded ? "motion" : "camera";
}

async function currentScene(host: SceneHost): Promise<{ scene: MotionScene; take?: string }> {
  const height = Number(host.height.value);
  const open = host.take();
  const take = open ? await takeFile(`${fileName(open.name)}.json`, open.text) : undefined;
  const partner = host.partner.recording?.partner;
  const face = faceSource(take !== undefined);
  const scene: MotionScene = {
    ...(partner && { partner }),
    figure: host.figure(),
    ...(height > 0 && { height }),
    ...(take && { motion: { start: 0, rate: 1, loop: !partner, take } }),
    ...(host.face.checked && { face: { from: face } }),
  };
  return { scene, ...(open && { take: open.text }) };
}

async function save(host: SceneHost): Promise<void> {
  const recording = host.partner.recording;
  const { scene, take } = await currentScene(host);
  if (recording !== host.partner.recording) {
    throw new Error("The scene changed while saving");
  }
  const source = motionSceneSource(scene);
  host.download(new Blob([source], { type: "text/plain" }), "motion-scene.world");
  if (scene.motion && take !== undefined) {
    host.download(new Blob([take], { type: "application/json" }), scene.motion.take.uri);
  }
  if (recording) {
    host.download(
      new Blob([recording.text], { type: "application/json" }),
      recording.partner.motion.take.uri,
    );
  }
}

function show(host: SceneHost, scene: MotionScene): void {
  host.setFigure(scene.figure);
  host.height.value = scene.height === undefined ? "" : String(scene.height);
  host.height.dispatchEvent(new Event("input"));
  if (host.face.checked !== (scene.face !== undefined)) {
    host.face.checked = scene.face !== undefined;
    host.face.dispatchEvent(new Event("change"));
  }
}

async function restorePartner(
  host: SceneHost,
  scene: MotionScene,
  files: readonly File[],
): Promise<void> {
  if (scene.partner) {
    const text = await loadTakeFile(scene.partner.motion.take, files);
    await host.partner.replace({ partner: scene.partner, text });
  } else {
    host.partner.clear();
  }
}

async function open(host: SceneHost, files: readonly File[]): Promise<void> {
  const world = files.find(({ name }) => name.endsWith(".world"));
  if (!world) {
    host.tell("Choose a .world scene, with the take it plays");
    return;
  }
  const scene = readMotionScene(await world.text());
  const take = scene.motion ? await loadTakeFile(scene.motion.take, files) : null;
  if (take !== null) {
    const lead = loadTake(take);
    await restorePartner(host, scene, files);
    host.openTake(lead, files.find(({ type }) => type.startsWith("video/")) ?? null);
  } else {
    host.partner.clear();
    host.refresh();
  }
  show(host, scene);
  if (scene.partner) {
    host.tell(`Playing ${scene.figure} with ${scene.partner.motion.take.uri}`);
    return;
  }
  host.tell(`Opened the scene: the ${scene.figure}${take === null ? "" : " playing its take"}`);
}

async function addPartner(host: SceneHost, file: File): Promise<void> {
  const lead = host.current();
  if (!lead) {
    throw new Error("Open or record the lead take first");
  }
  const text = await file.text();
  const take = await takeFile("partner-" + fileName(lead.name) + ".json", text);
  if (host.current() !== lead) {
    throw new Error("The lead take changed");
  }
  const figure = host.figure() === "robot" ? "mannequin" : "robot";
  const motion = { start: 0, rate: 1, loop: false, take };
  const partner = { figure, motion, position: { x: 1.3, y: 0, z: 0 } } as const;
  await host.partner.replace({ partner, text });
  host.refresh();
  host.tell(`Playing ${lead.name} with ${file.name} (${figure})`);
}

function placement(host: SceneHost): void {
  const offset = document.querySelector<HTMLInputElement>("#partner-offset");
  const remove = document.querySelector<HTMLButtonElement>("#remove-partner");
  if (!offset || !remove) {
    return;
  }
  host.partner.changed = (recording) => {
    remove.disabled = offset.disabled = !recording;
    offset.value = String(recording?.partner.position.x ?? 1.3);
    host.tell("");
  };
  offset.addEventListener("change", () => {
    if (Number.isFinite(offset.valueAsNumber)) {
      host.partner.place(offset.valueAsNumber);
      host.frame();
    }
  });
}

function partnerControls(host: SceneHost, report: (error: unknown) => void): void {
  const input = document.querySelector<HTMLInputElement>("#partner-file");
  document.getElementById("add-partner")?.addEventListener("click", () => input?.click());
  input?.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    if (file) {
      addPartner(host, file).catch(report);
    }
  });
  document.getElementById("remove-partner")?.addEventListener("click", () => {
    host.partner.clear();
    host.refresh();
    host.tell("Removed the partner");
  });
}

/** Wires a Save scene button and an Open scene file input to the page. */
export function sceneControls(
  host: SceneHost,
  saveButton: HTMLElement,
  input: HTMLInputElement,
): void {
  const report = (error: unknown) => {
    host.tell(error instanceof Error ? error.message : String(error));
  };
  document.getElementById("save-material")?.addEventListener("click", () => {
    const take = host.current();
    if (!take) {
      host.tell("Open or record a take first");
      return;
    }
    try {
      const archive = materialTake(take);
      host.download(
        new Blob([new Uint8Array(archive)], { type: "application/zip" }),
        fileName(take.name) + ".zip",
      );
      host.tell(
        "Import the ZIP in Animanta Materials, then choose it in a 3D room under Performers.",
      );
    } catch (error) {
      report(error);
    }
  });
  placement(host);
  partnerControls(host, report);
  saveButton.addEventListener("click", () => {
    save(host).catch(report);
  });
  input.addEventListener("change", () => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    open(host, files).catch(report);
  });
}

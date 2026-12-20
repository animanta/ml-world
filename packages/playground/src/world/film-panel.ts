import { shots } from "./camera-take";
import { roles, savedPerformance } from "./room-performers";
import type { RoomStage } from "./room-stage";
import { received } from "./shell-handoff";
import { film, linkMovie } from "./shot-film";
import type { Angle } from "./shot-film";

async function choose(stage: RoomStage, file: File) {
  if (file.size > 65536) {
    throw new Error("Choose shot.json from the extracted ZIP.");
  }
  const data: unknown = JSON.parse(await file.text());
  const { sdk, parentOrigin, authoring } = received();
  const result = await sdk.chooseMaterialFile({ parentOrigin, accept: ["video/mp4", ".mp4"] });
  if (result.status !== "selected") {
    throw new Error("Movie selection " + result.status);
  }
  const { world, table } = authoring;
  const performers = roles.flatMap((role) => savedPerformance(table, world, role) ?? []);
  return linkMovie(
    {
      source: authoring.shotSource,
      cameras: shots(world),
      mounts: stage.mounts?.pins(),
      performers,
      length: stage.length,
    },
    data,
    result.file,
  );
}

function download(angles: Angle[], status: HTMLElement) {
  const { sdk, parentOrigin } = received();
  const mediaType = "text/html";
  const bytes = new Blob([film(angles)], { type: mediaType });
  void sdk
    .saveFile({
      parentOrigin,
      mediaType,
      bytes,
      filename: "World-" + crypto.randomUUID().slice(0, 8) + ".avml.html",
    })
    .then((result) => {
      status.textContent = "Download " + result.status;
    });
}

function button(label: string, run: () => void) {
  const control = document.createElement("button");
  control.type = "button";
  control.textContent = label;
  control.onclick = run;
  return control;
}

function chooser(stage: RoomStage, add: (angle: Angle) => void, status: HTMLElement) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  const select = button("Add shot.json", () => {
    input.click();
  });
  input.onchange = () => {
    const file = input.files?.item(0);
    input.value = "";
    if (!file) {
      return;
    }
    select.disabled = true;
    status.textContent = "Choose the matching MP4 in Materials.";
    void choose(stage, file)
      .then(add)
      .catch((error: unknown) => {
        status.textContent =
          error instanceof Error && !(error instanceof SyntaxError)
            ? error.message
            : "Choose a World shot.json file.";
      })
      .finally(() => {
        select.disabled = false;
      });
  };
  return select;
}

export function filmPanel(stage: RoomStage) {
  const panel = document.createElement("details");
  const title = document.createElement("summary");
  title.textContent = "Make an animatic";
  const hint = document.createElement("p");
  hint.textContent =
    "Unzip each shot and import its MP4 into Materials. Add the local shot.json, then pick its movie. Import the downloaded film to watch in Animatic.";
  const row = document.createElement("div");
  const status = document.createElement("output");
  const list = document.createElement("span");
  const angles: Angle[] = [];
  const save = button("Download film", () => {
    download(angles, status);
  });
  const clear = button("Clear", () => {
    angles.length = 0;
    refresh();
  });
  const select = chooser(
    stage,
    (angle) => {
      film([...angles, angle]);
      angles.push(angle);
      refresh();
    },
    status,
  );
  function refresh() {
    list.textContent = angles.map((angle) => angle.cameraId).join(" → ");
    save.hidden = clear.hidden = !angles.length;
    select.hidden = angles.length === 2;
    status.textContent = "";
  }
  refresh();
  row.append(list, select, save, clear, status);
  panel.append(title, hint, row);
  return panel;
}

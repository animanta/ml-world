import { filmPanel } from "./film-panel";
import { FilmCamera } from "./shell-camera";
import type { RoomView } from "./room-view";
import { received } from "./shell-handoff";
import { roles, savedPerformance, stagePerformance, clearPerformance } from "./room-performers";
import type { Role } from "./room-performers";
import { RoomStage, readRecording } from "./room-stage";

function button(label: string, action: () => void) {
  const control = document.createElement("button");
  control.type = "button";
  control.textContent = label;
  control.onclick = action;
  return control;
}

function position(view: RoomView, role: Role) {
  const { position, rotation } = view.facingSpot();
  const side = role === "Lead" ? -0.85 : 0.85;
  if ("angle" in rotation) {
    throw new Error("Expected a room");
  }
  return {
    x: position.x + side * (1 - 2 * rotation.y ** 2),
    y: 0.96,
    z: (position.z ?? 0) - side * 2 * rotation.y * rotation.w,
  };
}

async function choose(view: RoomView, role: Role, status: HTMLElement) {
  const { authoring, sdk, parentOrigin } = received();
  const selection = await sdk.chooseMaterialFile({
    parentOrigin,
    accept: [".zip", "application/zip", ".json", "application/json"],
  });
  if (selection.status !== "selected") {
    status.textContent = selection.status;
    return;
  }
  status.textContent = "Checking recording…";
  const { file } = selection;
  await readRecording(file, new AbortController().signal);
  await authoring.edit((builder) => {
    stagePerformance(builder, { role, file, position: position(view, role) });
  });
}

interface Stage {
  view: RoomView;
  stage: RoomStage;
  readonly update: () => void;
}

function moveButton(role: Role, { view, update }: Stage, status: HTMLElement) {
  const { authoring } = received();
  const place = button("Move here", () => {
    void authoring
      .save({ kind: "entity", id: "cast/" + role, position: position(view, role) })
      .then(update, () => {
        status.textContent = "Could not move the performer";
      });
  });
  place.hidden = true;
  return place;
}

function slot(role: Role, { view, stage, update }: Stage) {
  const { authoring } = received();
  const row = document.createElement("div");
  const status = document.createElement("output");
  const place = moveButton(role, { view, stage, update }, status);
  const control = button("Choose take", () => {
    const task =
      control.textContent === "Remove"
        ? authoring.edit((builder) => {
            clearPerformance(builder, role);
          })
        : choose(view, role, status);
    control.disabled = true;
    void task
      .then(update, () => {
        status.textContent = "Check access and choose a Motion Lab take.";
      })
      .finally(() => {
        control.disabled = false;
      });
  });
  control.hidden = !authoring.writable;
  row.append(role, control, place, status);
  function refresh() {
    try {
      const part = savedPerformance(authoring.table, authoring.world, role);
      place.hidden = !part || !authoring.writable;
      control.textContent = part ? "Remove" : "Choose take";
      stage.sync(role, part, status);
      return !!part;
    } catch {
      stage.clear(role);
      status.textContent = "Unsupported recording";
      control.disabled = true;
      return false;
    }
  }
  return { row, refresh };
}

function playbackPanel(stage: RoomStage) {
  const panel = document.createElement("div");
  const toggle = button("Pause", () => {
    stage.playing = !stage.playing;
  });
  stage.onPlayChange = () => {
    toggle.textContent = stage.playing ? "Pause" : "Resume";
  };
  panel.append(toggle, stage.seek);
  return panel;
}

export function stagePanel(view: RoomView) {
  const stage = new RoomStage(view.scene);
  const film = new FilmCamera(view, stage);
  const panel = document.createElement("details");
  panel.className = "room-stage";
  const title = document.createElement("summary");
  title.textContent = "Performers";
  const slots = roles.map((role) => slot(role, { view, stage, update }));
  const playback = playbackPanel(stage);
  const hint = document.createElement("p");
  hint.textContent = "Choose a Motion Lab ZIP from Materials.";
  panel.append(
    title,
    hint,
    ...slots.map((item) => item.row),
    playback,
    film.panel,
    ...film.exportControls(),
    filmPanel(stage),
  );
  function update() {
    if (!document.hidden) {
      playback.hidden = !slots.map((item) => item.refresh()).some(Boolean);
      film.update();
    }
  }
  watchVisibility(stage, update);
  return { panel, update };
}

function watchVisibility(stage: RoomStage, update: () => void) {
  const clear = () => {
    for (const role of roles) {
      stage.clear(role);
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clear();
    } else {
      update();
    }
  });
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", update);
}

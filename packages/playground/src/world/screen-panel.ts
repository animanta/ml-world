import { received } from "./shell-handoff";
import { addScreen, changeScreen, savedScreen } from "./screen-source";
import { ScreenPlayer } from "./screen-player";
import { ScreenVideo } from "./screen-video";
import type { RoomView } from "./room-view";

function button(text: string, run: () => void) {
  const control = document.createElement("button");
  control.type = "button";
  control.textContent = text;
  control.onclick = run;
  return control;
}

function playback(player: ScreenPlayer) {
  const seek = document.createElement("input");
  seek.type = "range";
  seek.min = "0";
  seek.step = "0.001";
  seek.setAttribute("aria-label", "Movie time");
  const time = document.createElement("output");
  const toggle = button("Play movie", () => {
    if (player.video?.paused) {
      void player.play().catch(() => {});
    } else {
      player.video?.pause();
    }
  });
  seek.onchange = () => {
    player.recheck();
  };
  seek.oninput = () => {
    const video = player.video;
    if (video) {
      video.pause();
      video.currentTime = seek.valueAsNumber;
    }
  };
  function refresh() {
    const video = player.video;
    seek.disabled = toggle.disabled = !video;
    toggle.textContent = video && !video.paused ? "Pause movie" : "Play movie";
    seek.max = String(video?.duration ?? 0);
    seek.value = String(video?.currentTime ?? 0);
    time.textContent = video
      ? video.currentTime.toFixed(2) + " / " + video.duration.toFixed(2) + " s"
      : "";
  }
  return { elements: [toggle, seek, time], refresh };
}

async function choose(view: RoomView) {
  const { authoring, sdk, parentOrigin } = received();
  const previous = savedScreen(authoring.world, authoring.table);
  const picked = await sdk.chooseMaterialFile({ parentOrigin, accept: [".mp4", "video/mp4"] });
  if (picked.status !== "selected") {
    return;
  }
  const probe = new ScreenVideo(picked.file);
  try {
    await probe.open();
  } finally {
    probe.dispose();
  }
  if (document.hidden) {
    return;
  }
  await authoring.edit((builder) => {
    if (previous) {
      changeScreen(builder, previous.file, picked.file);
    } else {
      addScreen(builder, picked.file, view.facingSpot());
    }
  });
}

async function change(view: RoomView, removeMovie: boolean) {
  const { authoring } = received();
  const saved = savedScreen(authoring.world, authoring.table);
  if (saved) {
    await authoring.edit((builder) => {
      changeScreen(builder, saved.file, removeMovie ? "remove" : view.facingSpot());
    });
  }
}

function editing(view: RoomView, update: () => void) {
  const message = document.createElement("output");
  function run(action: Promise<void>) {
    message.textContent = "Checking movie…";
    chooseFile.disabled = move.disabled = remove.disabled = true;
    void action
      .then(
        () => {
          message.textContent = "";
        },
        () => {
          message.textContent = "Could not save. Check movie access and MP4 playback.";
        },
      )
      .finally(() => {
        chooseFile.disabled = move.disabled = remove.disabled = false;
        update();
      });
  }
  const chooseFile = button("Choose movie", () => {
    run(choose(view));
  });
  const move = button("Move screen here", () => {
    run(change(view, false));
  });
  const remove = button("Remove screen", () => {
    run(change(view, true));
  });
  return {
    elements: [chooseFile, move, remove, message],
    refresh(exists: boolean) {
      chooseFile.textContent = exists ? "Replace movie" : "Choose movie";
      move.hidden = remove.hidden = !exists;
    },
  };
}

export function screenPanel(view: RoomView) {
  const { authoring } = received();
  const panel = cinema();
  const status = document.createElement("output");
  const player = new ScreenPlayer(view.scene, status);
  const controls = playback(player);
  const edits = authoring.writable ? editing(view, update) : undefined;
  const retry = button("Reload movie", () => {
    player.clear();
    update();
  });
  const buttons = document.createElement("div");
  buttons.append(...(edits?.elements ?? []));
  const transport = document.createElement("div");
  transport.append(...controls.elements);
  panel.append(buttons, transport, status, retry);
  function update() {
    if (document.hidden) {
      player.clear();
      return;
    }
    try {
      const saved = savedScreen(authoring.world, authoring.table);
      panel.hidden = !saved && !edits;
      retry.hidden = !saved;
      edits?.refresh(!!saved);
      player.update(saved);
    } catch {
      player.clear();
      status.textContent = "Unsupported screen";
    }
  }
  view.scene.onBeforeRenderObservable.add(() => {
    if (panel.open) {
      controls.refresh();
    }
  });
  watch(player, update);
  return { player, panel, update };
}

function watch(player: ScreenPlayer, update: () => void) {
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pagehide", () => {
    player.clear();
  });
  window.addEventListener("pageshow", update);
  window.addEventListener("focus", () => {
    player.recheck();
  });
}

function cinema() {
  const panel = document.createElement("details");
  panel.className = "cinema";
  const summary = document.createElement("summary");
  summary.textContent = "Cinema";
  panel.append(summary);
  return panel;
}

import { isCourse } from "./ride-course";
// The Animanta editor's board: the Playground itself, keeping its board in
// the World document the editor is open on. A World Animanta has just
// created can also start as a sample document or an empty scene.
import { isGraph } from "./graph-network";
import { arrangeGraph } from "./graph-document";
import { deskMounts } from "./shell-desk";
import { boardLocations } from "./shell-locations";
import { hostBoard } from "./board-host";
import { sampleButton, startSample } from "./sample-document";
import { startScene } from "./room-starter";
import { ShellBoard, isUntouched } from "./shell-board";
import { opening } from "./shell-readiness";
import { received } from "./shell-handoff";
import { leaveBoard, openPage } from "./shell-pages";

const { authoring } = received();

const store = new ShellBoard(authoring, (problem) => {
  console.error(`The board was not saved: ${problem}`);
});

const to3d = document.getElementById("to3d");

/** Shows the board in 3D: the room loads on first use and then owns the switch. */
function boardIn3d(): void {
  if (to3d instanceof HTMLButtonElement) {
    void import("./shell-board-3d").then(({ viewBoardIn3d }) => {
      viewBoardIn3d(to3d);
    });
  }
}

hostBoard(store, (name, mode) => {
  if (name === "board-3d") {
    boardIn3d();
  } else if (name === "space") {
    void import("./shell-space").then(({ openSpace }) => {
      openSpace();
    });
  } else {
    void openPage(name, mode);
  }
});

if (to3d instanceof HTMLButtonElement) {
  to3d.hidden = false;
  to3d.addEventListener("click", boardIn3d, { once: true });
}

const links = document.querySelector(".playground-links");

const stage = document.getElementById("stage");

const arrange = document.createElement("button");
arrange.textContent = "Force layout";
arrange.hidden = true;
arrange.onclick = () => {
  arrange.disabled = true;
  arrange.textContent = "Force layout";
  void store
    .flush()
    .then(() => authoring.edit(arrangeGraph))
    .then(refresh)
    .catch((error: unknown) => {
      arrange.textContent = error instanceof Error ? error.message : "Could not arrange the graph";
    })
    .finally(() => {
      arrange.disabled = false;
    });
};
if (authoring.writable) {
  links?.append(arrange);
}

let fitSample = false;

if (links && stage && authoring.writable && isUntouched(authoring.world)) {
  const link = document.createElement("a");
  link.href = "?room";
  link.textContent = "Blank 3D scene";
  link.title = "Start an empty scene for building, walking and filming";
  link.addEventListener("click", (event) => {
    event.preventDefault();
    link.remove();
    void authoring
      .edit(startScene)
      .then(refresh)
      .catch((error: unknown) => {
        const message = document.createElement("span");
        message.setAttribute("role", "status");
        message.textContent = error instanceof Error ? error.message : "Could not start a scene";
        links.append(message);
      });
  });
  const sample = sampleButton((name) => {
    void authoring
      .edit((builder) => {
        startSample(builder, name);
      })
      .then(() => {
        fitSample = true;
        refresh();
      })
      .catch((error: unknown) => {
        sample.textContent = error instanceof Error ? error.message : "Could not start the sample";
      });
  });
  sample.className = "sample-document";
  links.append(link, sample);
  // Once the board is touched it is this World's, and stays.
  stage.addEventListener(
    "pointerdown",
    () => {
      link.remove();
      sample.remove();
    },
    { capture: true, once: true },
  );
}

const { board, remember, showBoard } = await import("../main");

const detach = boardLocations(board);

let pending = false;

let updating = false;

function refresh(): void {
  pending = true;
  if (!updating) {
    updating = true;
    requestAnimationFrame(() => void update());
  }
}

function needsScene() {
  return authoring.world.space === "3d" || isCourse(authoring.world);
}

async function displayWorld(): Promise<void> {
  if (!isUntouched(authoring.world)) {
    links?.querySelector('a[href="?room"]')?.remove();
    links?.querySelector(".sample-document")?.remove();
    if (needsScene()) {
      closeDesk();
      store.stop();
      detach();
      leaveBoard();
      await import("./shell-scene");
      return;
    }
  }
  await store.refresh(showBoard);
  arrange.hidden = !isGraph(authoring.world);
  if (fitSample) {
    board.setView(board.home());
    fitSample = false;
  }
}

async function update(): Promise<void> {
  try {
    if (board.dragActive || board.tools.drawing) {
      return;
    }
    pending = false;
    await displayWorld();
  } catch (error) {
    console.error("Could not display the latest World", error);
  } finally {
    updating = false;
    if (pending) {
      refresh();
    }
  }
}

const closeDesk = deskMounts(
  board,
  async () => {
    if (isUntouched(authoring.world)) {
      remember();
    }
    await store.flush();
    links?.querySelector('a[href="?room"]')?.remove();
    links?.querySelector(".sample-document")?.remove();
  },
  refresh,
);
// Catch any edits received while the board was loading.
refresh();

// Shell keeps the frame hidden behind the preview until it has content.
board.render("now");
opening.ready();

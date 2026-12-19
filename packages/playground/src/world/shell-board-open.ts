// The Animanta editor's board: the Playground itself, keeping its board in
// the World document the editor is open on. A World Animanta has just
// created can instead become a 3D room, until the board is first touched.
import { deskMounts } from "./shell-desk";
import { boardLocations } from "./shell-locations";
import { hostBoard } from "./board-host";
import { furnishStarter } from "./room-starter";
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

/** Furnishes the starter room and opens it in place of the board. */
async function becomeRoom(): Promise<void> {
  closeDesk();
  store.stop();
  await authoring.edit(furnishStarter);
  detach();
  leaveBoard();
  await import("./shell-room");
}

const links = document.querySelector(".playground-links");

const stage = document.getElementById("stage");

if (links && stage && authoring.writable && isUntouched(authoring.world)) {
  const link = document.createElement("a");
  link.href = "?room";
  link.textContent = "3D room";
  link.title = "Turn this new World into a room to walk through";
  link.addEventListener("click", (event) => {
    event.preventDefault();
    void becomeRoom();
  });
  links.append(link);
  // Once the board is touched it is this World's, and stays.
  stage.addEventListener(
    "pointerdown",
    () => {
      link.remove();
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

async function displayWorld(): Promise<void> {
  if (!isUntouched(authoring.world)) {
    links?.querySelector('a[href="?room"]')?.remove();
    if (authoring.world.space === "3d") {
      closeDesk();
      store.stop();
      detach();
      leaveBoard();
      await import("./shell-room");
      return;
    }
  }
  await store.refresh(showBoard);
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
  },
  refresh,
);
// Catch any edits received while the board was loading.
refresh();

// Board and card rendering were queued by main before this frame.
requestAnimationFrame(() => {
  opening.ready();
});

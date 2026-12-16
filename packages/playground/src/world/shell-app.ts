// The Animanta editor's app script, `app.js`, which `editor.js` loads once it
// has connected. The board, the 3D room and the board's experiments are one
// file so they share their code (Animanta takes at most 64 assets in a
// release), and each part runs only when it is opened: a 3D World starts the
// room, any other World the board.
import { isUntouched } from "./shell-board";
import { received } from "./shell-handoff";

const { world } = received().authoring;

await (world.space === "3d" && !isUntouched(world)
  ? import("./shell-room")
  : import("./shell-board-open"));

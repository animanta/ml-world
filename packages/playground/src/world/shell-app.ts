import { isCourse } from "./ride-course";
import { installProvider } from "./shell-formats";
import { docong } from "./docong";
// The Animanta editor's app script, `app.js`, which `editor.js` loads once it
// has connected. The board, the 3D room and most experiments are one
// file so they share their code (Animanta takes at most 64 assets in a
// release), and each part runs only when it is opened: a 3D World starts the
// room, any other World the board.
import { isUntouched } from "./shell-board";
import { received } from "./shell-handoff";
import { opening } from "./shell-readiness";

installProvider(docong);

const { authoring, sdk, parentOrigin } = received();

const { world } = authoring;

void sdk.discoverHost(parentOrigin).then(({ savedPreview }) => {
  if (savedPreview && authoring.writable) {
    opening.watch(authoring);
  }
});

await ((world.space === "3d" || isCourse(world)) && !isUntouched(world)
  ? import("./shell-scene")
  : import("./shell-board-open"));

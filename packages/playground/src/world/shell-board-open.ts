// The Animanta editor's board script, `board.js`: the Playground itself,
// keeping its board in the World document the editor is open on.
import { hostBoard } from "./board-host";
import { ShellBoard } from "./shell-board";
import { received } from "./shell-handoff";
import { openPage } from "./shell-pages";

hostBoard(
  new ShellBoard(received().authoring, (problem) => {
    console.error(`The board was not saved: ${problem}`);
  }),
  (name, mode) => {
    void openPage(name, mode);
  },
);

await import("../main");

import { received } from "./shell-handoff";
import { WorldOpening } from "./shell-opening";

export const opening = new WorldOpening(received().opening);

window.addEventListener(
  "pagehide",
  () => {
    opening.close();
  },
  { once: true },
);

import { received } from "./shell-handoff";
import { machineWorld } from "./machine-sample";

await (machineWorld(received().authoring.world)
  ? import("./shell-machine")
  : import("./shell-room"));

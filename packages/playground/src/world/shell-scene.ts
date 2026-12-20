import { motionProfile } from "./motion-sample";
import { isCourse } from "./ride-course";
import { received } from "./shell-handoff";
import { machineWorld } from "./machine-sample";

const { world } = received().authoring;
if (world.profile === motionProfile) {
  await import("./shell-motion");
} else if (isCourse(world)) {
  await import("./shell-ride");
} else {
  await (machineWorld(world) ? import("./shell-machine") : import("./shell-room"));
}

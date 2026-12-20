import type { MountContext } from "@canvas-ir/world-document";
import { motionWindow } from "./motion-window";
import { rideWindow } from "./ride-window";
import { machineWindow } from "./machine-window";
import { SandboxWindow } from "./sandbox-window";
import { paintWindow } from "./paint-window";
import { Components, EventRouter, Scene } from "canvas-ir";
import { ImageRegistry } from "@canvas-ir/toolkit";
import type { GalaxyHost } from "../galaxy-demo";
import type { ReaderHost } from "../reader";
import { Reader } from "../reader";
import { declaration } from "../declaration-demo";
import { warAndPeace } from "../book-demo";
import { TenMillionPoints } from "../points-demo";
import { WorldMap } from "../map-demo";
import { StarsAndPlanets } from "../galaxy-demo";

export function sampleContent(name: string, render: () => void, context: MountContext) {
  const scene = new Scene({ version: 1, ops: [] });
  const router = new EventRouter(scene);
  const images = new ImageRegistry({ trace: false });
  const components = new Components(scene, router, {
    recorder: { captureSource: false, describeImage: images.describe },
  });
  const host = {
    render,
    log() {},
    zoom: () => 1,
    components: () => components,
    recorder: { captureSource: false, describeImage: images.describe },
    toPage: (x: number, y: number) => ({ x, y }),
  };
  const painting = name === "paint" ? paintWindow(components, context) : undefined;
  const physics =
    name === "physics" ? new SandboxWindow({ scene, components }, context, render) : undefined;
  const shared = simulation(name, components, { context, render }) ?? physics ?? painting;
  const demo = shared ?? create(name, { scene, router }, host);
  return {
    scene,
    router,
    images,
    demo,
    physics,
    shared,
    flush() {
      if (demo instanceof WorldMap) {
        demo.flush();
      }
    },
  };
}

function simulation(
  name: string,
  components: Components,
  { context, render }: { context: MountContext; render: () => void },
) {
  if (name === "motion") {
    return motionWindow(components, context, render);
  }
  if (name === "ride") {
    return rideWindow(components, render, { context });
  }
  return name === "machine" ? machineWindow(components, context, render) : undefined;
}

function create(
  name: string,
  { scene, router }: { scene: Scene; router: EventRouter },
  host: ReaderHost & GalaxyHost,
) {
  switch (name) {
    case "map":
      return new WorldMap(scene, router, { ...host, reader: () => host });
    case "galaxy":
      return new StarsAndPlanets(scene, router, host);
    case "points":
      return new TenMillionPoints(scene, router, host);
    case "book":
      return new Reader(scene, router, host, warAndPeace);
    case "declaration":
      return new Reader(scene, router, host, declaration);
    default:
      throw new Error("Unknown sample");
  }
}

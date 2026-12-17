import { Physics } from "@canvas-ir/physics";
import { SceneObserver } from "@canvas-ir/observation";
import { Execution, sourceTime } from "@canvas-ir/runtime";
import type { SourceRange } from "@canvas-ir/runtime";
import { filmImage, registerFilm } from "./film";
import type { ResourceFetch, WorldSnapshot } from "@canvas-ir/world-document";
import { RecordingContext, Scene, toSVG } from "canvas-ir";
import { AuthoringDocument } from "./authoring";
import { sources } from "./sources";

const costumes: Readonly<Record<string, { width: number; height: number; paint: string }>> = {
  screen: { width: 135, height: 70, paint: "#1b5f79" },
  ground: { width: 400, height: 20, paint: "#493f34" },
};

function cinemaScene(world: WorldSnapshot): Scene {
  const draw = new RecordingContext();
  for (const entity of world.entities.values()) {
    const { x, y } = entity.worldPosition;
    const costume = costumes[entity.kind] ?? { width: 18, height: 18, paint: "#ed9944" };
    draw.beginGroup({ id: entity.id });
    draw.fillStyle = costume.paint;
    if (entity.id === "screen") {
      draw.drawImage(filmImage(0), x * 50, 200 - y * 50);
    } else {
      draw.fillRect(x * 50, 200 - y * 50, costume.width, costume.height);
    }
    draw.endGroup();
  }
  return new Scene(draw.getDocument());
}

function registerPhysics(execution: Execution, scene: Scene) {
  const frequency = 60;
  const physics = new Physics(scene, { step: 1 / frequency });
  physics.add("floor", { type: "static" });
  physics.add("visitor");
  let steps = 0;
  let events = 0;
  execution.registerSimulation("planck", {
    hz: frequency,
    step: (_clock, dt) => {
      physics.step(dt);
      steps += 1;
    },
  });
  execution.schedule(0.25, () => {
    events += 1;
  });
  return () => ({ steps, events, visitor: scene.bounds("visitor") });
}

function cinemaObserver(
  world: WorldSnapshot,
  scene: Scene,
  playback: { execution: Execution; frame: Awaited<ReturnType<typeof registerFilm>> },
) {
  const { execution, frame } = playback;
  const screen = scene.groupOps("screen")[0];
  return new SceneObserver(scene, {
    sources: sources(world),
    render: (document, options) => {
      const sample = frame();
      if (sample.status !== "ready") {
        throw new Error(sample.reason);
      }
      const ops = document.ops.map((op) =>
        op.id === screen && op.kind === "image"
          ? { ...op, image: filmImage(sample.value.frame) }
          : op,
      );
      return toSVG({ ...document, ops }, options);
    },
    readState: () => ({
      instanceId: execution.id,
      occurrenceId: "cinema",
      coordinateSpace: "cinema-canvas",
      clocks: [execution.readClock(), execution.readClock("screen")],
      revision: 0,
    }),
  });
}

export async function createCinema(source: string, fetch?: ResourceFetch) {
  const document = new AuthoringDocument(source);

  const execution = new Execution("cinema");
  const frame = await registerFilm(execution, document.world, fetch);
  const scene = cinemaScene(document.world);

  const stats = registerPhysics(execution, scene);
  const observer = cinemaObserver(document.world, scene, { execution, frame });
  return {
    execution,
    frame,
    stats,
    save: () => document.save(),
    sampleCut: (range: SourceRange, parentSeconds: number) => {
      const local = sourceTime(range, parentSeconds);
      return local === undefined ? undefined : frame(local);
    },
    exportSource: () => document.exportSource(),
    capture: () =>
      observer.capture({
        views: [{ id: "cinema", rect: { x: 0, y: 0, width: 400, height: 225 } }],
        queries: [
          { kind: "bounds", runtimeId: "visitor" },
          { kind: "bounds", runtimeId: "screen" },
        ],
      }),
    dispose: () => {
      observer.dispose();
      execution.dispose();
    },
  };
}

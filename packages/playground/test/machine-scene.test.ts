import { initialMachine, savedMachine } from "../src/world/machine-sample";
import { openWorldSource } from "@canvas-ir/world-document";
import { expect, test } from "bun:test";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import HavokPhysics from "@babylonjs/havok";
import { buildMachine } from "../src/machine";
import { machineDesign } from "../src/machine-design";
import { machineSource, readMachine } from "../src/machine-scene";

const fixture = await Bun.file(new URL("../fixtures/machine.world", import.meta.url)).text();

const wasmFile = Bun.file(
  new URL(import.meta.resolve("@babylonjs/havok/lib/esm/HavokPhysics.wasm")),
);

const wasm = await HavokPhysics({ wasmBinary: await wasmFile.arrayBuffer() });

test("the machine saves as a World file of placed, turned parts with bodies", () => {
  expect(machineSource(machineDesign())).toBe(fixture);
  expect(readMachine(fixture)).toEqual(machineDesign());
  expect(fixture).toContain('version="5"');
  expect(fixture).toContain('<entity id="domino3" kind="box" component="pin:box"');
});

function tableScene() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, wasm));
  // The table the machine stands on.
  const table = CreateBox("table", { width: 40, height: 1, depth: 40 }, scene);
  table.position.y = -0.5;
  new PhysicsAggregate(table, PhysicsShapeType.BOX, { mass: 0, friction: 0.5 }, scene);
  const shadows = new ShadowGenerator(
    256,
    new DirectionalLight("sun", new Vector3(0, -1, 0), scene),
  );
  return { engine, scene, shadows };
}

function runFor(
  steps: number,
  design: ReturnType<typeof machineDesign>,
  target = new Vector3(2, 0, -1),
) {
  const { engine, scene, shadows } = tableScene();
  let arrived = false;
  const along = new Vector3(1, 0, 0);
  const machine = buildMachine(
    scene,
    shadows,
    {
      target,
      along,
      onArrive: () => {
        arrived = true;
      },
    },
    design,
  );
  const start = machine.snapshot();
  const play = () => {
    machine.run();
    for (let step = 0; step < steps; step++) {
      scene.getPhysicsEngine()?._step(1 / 60);
      scene.onAfterPhysicsObservable.notifyObservers(scene);
    }
    return machine.snapshot();
  };
  const end = play();
  const replay = play();
  scene.dispose();
  engine.dispose();
  return { start, end, arrived, replay };
}

test("the machine built from its file runs as the one designed in code", () => {
  const fromFile = runFor(240, readMachine(fixture));
  // Before a run the first ball is where the file places it, in the table's frame.
  expect(fromFile.start[0]?.[0]).toBeCloseTo(2 + 9.05, 6);
  expect(fromFile.start[0]?.[1]).toBeCloseTo(2.54, 6);
  // Four seconds in, it has rolled down the ramps.
  expect(fromFile.end[0]?.[1]).toBeLessThan(0.5);
  expect(fromFile.end).toEqual(runFor(240, machineDesign()).end);
});

test("the saved standalone machine tips every domino and carries the last ball to the target", () => {
  const opened = openWorldSource(initialMachine());
  if (!opened.ok) {
    throw new Error("Missing machine");
  }
  const design = savedMachine(opened.value);
  const result = runFor(355, design, Vector3.Zero());
  expect(result.replay).toEqual(result.end);
  expect(result.arrived).toBe(true);
  expect(result.end[0]?.[0]).toBeGreaterThan(4);
  const tiles = result.end.slice(1, -1);
  expect(tiles.length).toBeGreaterThan(10);
  for (const position of tiles) {
    expect(position[1]).toBeLessThan(0.28);
  }
  expect(runFor(355, design, Vector3.Zero()).end).toEqual(result.end);
});

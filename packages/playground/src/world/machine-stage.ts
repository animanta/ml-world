import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { buildMachine } from "../machine";
import type { MachineDesign } from "../machine-design";
import type { loadHavok } from "./havok-source";

function lighting(scene: Scene) {
  scene.clearColor = new Color4(0.88, 0.92, 0.97, 1);
  const fill = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
  fill.intensity = 0.68;
  const sun = new DirectionalLight("sun", new Vector3(-0.6, -1, 0.45), scene);
  sun.intensity = 0.58;
  sun.position = new Vector3(9, 9, -5);
  const shadows = new ShadowGenerator(1024, sun);
  shadows.setDarkness(0.22);
  return shadows;
}

function surface(scene: Scene) {
  const table = CreateBox("table", { width: 40, height: 1, depth: 40 }, scene);
  table.position.y = -0.5;
  table.receiveShadows = true;
  const surfaceMaterial = new StandardMaterial("porcelain", scene);
  surfaceMaterial.diffuseColor = Color3.FromHexString("#d3e2ed");
  surfaceMaterial.specularColor = Color3.Black();
  table.setMaterialById(surfaceMaterial.id);
  new PhysicsAggregate(table, PhysicsShapeType.BOX, { mass: 0, friction: 0.5 }, scene);
  const target = new StandardMaterial("target", scene);
  target.diffuseColor = Color3.FromHexString("#db2754");
  for (const [index, diameter] of [0.88, 0.68, 0.46, 0.24].entries()) {
    const ring = CreateCylinder("ring", { height: 0.006, diameter, tessellation: 48 }, scene);
    ring.position.y = 0.004 + index * 0.006;
    ring.setMaterialById(index % 2 === 0 ? target.id : surfaceMaterial.id);
  }
  return target;
}

interface StageOptions {
  design: MachineDesign;
  wasm: Awaited<ReturnType<typeof loadHavok>>;
  arrived: () => void;
}

export function machineStage(canvas: HTMLCanvasElement, options: StageOptions) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
  const scene = new Scene(engine);
  try {
    return populate(scene, options);
  } catch (error) {
    engine.dispose();
    throw error;
  }
}

function view(scene: Scene) {
  const camera = new ArcRotateCamera("view", -1.78, 1.02, 10, new Vector3(4.6, 0.87, 0), scene);
  camera.minZ = 0.1;
  camera.fov = 0.59;
  return camera;
}

function populate(scene: Scene, { design, wasm, arrived }: StageOptions) {
  const camera = view(scene);
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, wasm));
  scene.physicsEnabled = false;
  const target = surface(scene);
  const initial = target.diffuseColor;
  const machine = buildMachine(
    scene,
    lighting(scene),
    {
      target: Vector3.Zero(),
      along: new Vector3(1, 0, 0),
      onArrive() {
        target.diffuseColor = Color3.FromHexString("#059669");
        arrived();
      },
    },
    design,
  );
  return {
    machine,
    scene,
    reset() {
      target.diffuseColor = initial;
      machine.reset();
    },
    run() {
      target.diffuseColor = initial;
      machine.run();
    },
    overhead(top: boolean) {
      camera.beta = top ? 0.18 : 1.02;
      camera.alpha = top ? -Math.PI / 2 : -1.78;
    },
    dispose() {
      scene.getEngine().dispose();
    },
  };
}

import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Scene } from "@babylonjs/core/scene";
import { duration, frameIndexAt, SCRIPTS, solveTake, synthesize, sub, v } from "@canvas-ir/motion";
import type { Table } from "ml-collab-codec";
import { Mannequin } from "../motion/mannequin";
import { savedMotion } from "./motion-sample";
import type { MotionEdit } from "./motion-sample";

export function recording(name: string) {
  const script = SCRIPTS.find((item) => item.name === name);
  if (!script) {
    throw new Error("Missing motion script");
  }
  const { take } = synthesize(script, { fps: 24 });
  const bodies = solveTake(take);
  const origin = bodies[0]?.root;
  return {
    name,
    length: duration(take) / 1000,
    pose(time: number) {
      const body = bodies[frameIndexAt(take, time * 1000)];
      if (!body) {
        return undefined;
      }
      const offset = origin && body.root ? sub(body.root, origin) : v(0, 0, 0);
      return { body, offset };
    },
  };
}

function studio(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.89, 0.94, 0.98, 1);
  const light = new HemisphericLight("sky", new Vector3(0, 1, 0.6), scene);
  light.intensity = 1.1;
  const camera = new ArcRotateCamera(
    "view",
    Math.PI / 2,
    Math.PI / 2,
    3,
    new Vector3(0, 0, 0),
    scene,
  );
  camera.minZ = 0.05;
  const actor = new Mannequin(scene, "study");
  return { engine, scene, camera, actor };
}

export const motionActions = ["Play", "Pause", "Reset", "Turn", "Next take", "Speed"] as const;

export class MotionPlayer {
  readonly canvas = document.createElement("canvas");

  private readonly stage: ReturnType<typeof studio>;

  private take: ReturnType<typeof recording> | undefined;

  private frame = 0;

  private last = 0;

  private rate = 1;

  private closed = false;

  time = 0;

  constructor(
    private readonly changed: () => void,
    private readonly edit: (edit: MotionEdit) => void,
  ) {
    this.canvas.width = 1120;
    this.canvas.height = 510;
    this.stage = studio(this.canvas);
  }

  get length() {
    return this.take?.length ?? 0;
  }

  get status() {
    return this.take
      ? this.take.name +
          "  ·  " +
          String(this.rate) +
          "×  ·  " +
          this.time.toFixed(2) +
          " / " +
          this.length.toFixed(2) +
          " s"
      : "Take unavailable";
  }

  load(table: Table) {
    const settings = savedMotion(table);
    if (!settings) {
      this.pause();
      this.take = undefined;
      this.draw();
      return;
    }
    this.rate = settings.rate;
    if (this.take?.name !== settings.name) {
      this.pause();
      this.time = 0;
      this.take = recording(settings.name);
    }
    this.draw();
    void this.stage.scene.whenReadyAsync().then(() => {
      if (!this.closed) {
        this.draw();
      }
    });
  }

  private draw() {
    const { actor, scene } = this.stage;
    const pose = this.take?.pose(this.time);
    if (pose) {
      actor.show(pose.body, pose.offset);
    } else {
      actor.root.setEnabled(false);
    }
    scene.render();
    this.changed();
  }

  private readonly tick = (now: number) => {
    this.time = Math.min(
      this.length,
      this.time + (Math.max(0, now - this.last) * this.rate) / 1000,
    );
    this.last = now;
    this.frame = this.time < this.length ? requestAnimationFrame(this.tick) : 0;
    this.draw();
  };

  private pause() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  seek(seconds: number) {
    this.pause();
    this.time = Math.min(this.length, Math.max(0, seconds));
    this.draw();
  }

  private play() {
    this.pause();
    if (this.time >= this.length) {
      this.time = 0;
    }
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  press(index: number) {
    const action = motionActions[index];
    if (!this.take) {
      return;
    }
    switch (action) {
      case "Play":
        this.play();
        break;
      case "Pause":
        this.pause();
        break;
      case "Reset":
        this.seek(0);
        break;
      case "Turn":
        this.stage.camera.alpha += Math.PI / 4;
        this.draw();
        break;
      case "Next take":
      case "Speed":
        this.edit(action);
        break;
    }
  }

  close() {
    this.pause();
    this.closed = true;
    this.stage.engine.dispose();
  }
}

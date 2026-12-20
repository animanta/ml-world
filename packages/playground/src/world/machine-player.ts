import type { Table } from "ml-collab-codec";
import { loadHavok } from "./havok-source";
import { machineStage } from "./machine-stage";
import { savedMachine } from "./machine-sample";

export class MachinePlayer {
  readonly canvas = document.createElement("canvas");

  private stage?: ReturnType<typeof machineStage>;

  private frame = 0;

  private generation = 0;

  private top = false;

  private start = 0;

  private arrived = false;

  status = "Loading machine…";

  constructor(private readonly changed: () => void) {
    this.canvas.width = 1120;
    this.canvas.height = 560;
  }

  get ready() {
    return !!this.stage;
  }

  async load(table: Table) {
    this.close();
    const request = this.generation;
    this.status = "Loading machine…";
    try {
      const design = savedMachine(table);
      const wasm = await loadHavok();
      if (request !== this.generation) {
        return;
      }
      this.stage = machineStage(this.canvas, {
        design,
        wasm,
        arrived: () => {
          this.arrived = true;
        },
      });
      this.stage.overhead(this.top);
      this.stage.reset();
      this.stage.scene.render();
      await this.stage.scene.whenReadyAsync();
      if (request === this.generation) {
        this.status = "Ready • Roll the gold ball onto the target";
        this.draw();
      }
    } catch {
      if (request === this.generation) {
        this.close();
        this.status = "Could not load the machine or its physics engine.";
        this.changed();
      }
    }
  }

  private draw() {
    this.stage?.scene.render();
    this.changed();
  }

  run() {
    if (!this.stage) {
      return;
    }
    cancelAnimationFrame(this.frame);
    this.arrived = false;
    this.stage.run();
    this.start = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  reset() {
    cancelAnimationFrame(this.frame);
    this.stage?.reset();
    this.status = "Ready • Roll the gold ball onto the target";
    this.draw();
  }

  turn() {
    this.top = !this.top;
    this.stage?.overhead(this.top);
    this.draw();
  }

  private advance(stage: ReturnType<typeof machineStage>, now: number) {
    const { scene, machine } = stage;
    const due = Math.min(machine.steps + 12, Math.floor((now - this.start) * 0.06));
    while (machine.running && !this.arrived && machine.steps < due) {
      scene.getPhysicsEngine()?._step(1 / 60);
      scene.onAfterPhysicsObservable.notifyObservers(scene);
    }
  }

  private readonly tick = (now: number) => {
    const stage = this.stage;
    if (!stage) {
      return;
    }
    this.advance(stage, now);
    const { machine } = stage;
    const time = (machine.steps / 60).toFixed(2) + " s";
    this.status = this.arrived ? "Target reached • " + time : time;
    if (!this.arrived && machine.running) {
      this.frame = requestAnimationFrame(this.tick);
    } else if (!this.arrived) {
      this.status = "Time up • Try again";
    }
    this.draw();
  };

  close() {
    this.generation++;
    cancelAnimationFrame(this.frame);
    this.stage?.dispose();
    delete this.stage;
  }
}

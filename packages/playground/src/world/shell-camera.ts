import { moviePanel } from "./shot-export";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { RoomView } from "./room-view";
import type { RoomStage } from "./room-stage";
import { angleAt, shots, writeShot } from "./camera-take";
import type { CameraPose, Shot } from "./camera-take";
import { received } from "./shell-handoff";

function point({ x, y, z }: Vector3) {
  return { x, y, z };
}

function capture(view: RoomView, time: number): CameraPose {
  const walking = view.eye;
  const eye = walking?.position ?? view.orbit.position;
  const target = walking ? eye.add(walking.forward.scale(3)) : view.orbit.target;
  return { time, eye: point(eye), target: point(target) };
}

function show(view: RoomView, { eye, target }: CameraPose) {
  const camera = view.orbit;
  camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
  camera.setTarget(new Vector3(target.x, target.y, target.z));
  camera.setPosition(new Vector3(eye.x, eye.y, eye.z));
}

function control(title: string) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = title;
  return button;
}

interface Recording {
  frames: CameraPose[];
  revision: number;
}

export class FilmCamera {
  readonly panel = document.createElement("div");

  private readonly select = document.createElement("select");

  private readonly record = control("Record move");

  private readonly save = control("Save angle");

  private readonly status = document.createElement("output");

  private readonly author = received().authoring;

  private current: Shot | undefined;

  private recording: Recording | undefined;

  constructor(
    private readonly view: RoomView,
    private readonly stage: RoomStage,
  ) {
    this.select.setAttribute("aria-label", "Virtual camera");
    this.select.onchange = () => {
      this.choose();
    };
    this.panel.append(this.select);
    if (this.author.writable) {
      this.save.onclick = () => {
        void this.commit([capture(view, 0)]);
      };
      this.record.onclick = () => {
        this.toggle();
      };
      this.panel.append(this.save, this.record);
    }
    this.panel.append(this.status);
    view.scene.onBeforeRenderObservable.add(() => {
      this.frame();
    });
    const free = () => {
      if (this.current) {
        this.release("");
      }
    };
    view.element.addEventListener("pointerdown", free);
    view.element.addEventListener("wheel", free);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.recording) {
        this.release("Recording cancelled");
      }
    });
  }

  exportControls() {
    return moviePanel({ view: this.view, stage: this.stage, selected: () => this.current });
  }

  update() {
    const selected = this.select.value;
    const options = shots(this.author.world);
    this.select.replaceChildren(new Option("Free camera", ""));
    for (const { camera, view, track } of options) {
      const label = track.length > 1 ? " · move" : " · still";
      this.select.add(new Option(camera + label, view));
    }
    this.select.value = selected;
    this.current = options.find((option) => option.view === selected);
    if (!this.current) {
      this.select.value = "";
    }
  }

  private choose() {
    if (this.view.walking || this.view.playing) {
      this.release("Stop walking and physics before replay");
      return;
    }
    this.update();
    this.view.select("");
    this.status.textContent = "";
  }

  private release(message: string) {
    this.current = undefined;
    this.recording = undefined;
    this.select.value = "";
    this.status.textContent = message;
    this.record.textContent = "Record move";
    this.save.disabled = this.select.disabled = this.stage.seek.disabled = false;
  }

  private toggle() {
    if (this.recording) {
      this.release("Recording cancelled");
      return;
    }
    if (!this.stage.length || this.view.playing) {
      this.status.textContent = "Load performers and stop physics first";
      return;
    }
    this.release("Move the camera for one replay");
    this.record.textContent = "Cancel move";
    this.save.disabled = this.select.disabled = this.stage.seek.disabled = true;
    this.stage.restart();
    this.recording = {
      frames: [capture(this.view, 0)],
      revision: this.author.saved.revision,
    };
  }

  private frame() {
    if (this.recording) {
      this.collect(this.recording);
    } else if (this.current) {
      if (this.view.walking || this.view.playing) {
        this.release("");
        return;
      }
      show(this.view, angleAt(this.current.track, this.stage.elapsed));
    }
  }

  private canRecord() {
    return this.stage.length > 0 && this.stage.playing && !this.view.playing;
  }

  private collect(recording: Recording) {
    const { frames, revision } = recording;
    const time = this.stage.elapsed;
    if (revision !== this.author.saved.revision || !this.canRecord()) {
      this.release("Recording cancelled because the scene or playback changed");
      return;
    }
    if (this.stage.wrapped) {
      frames.push(capture(this.view, this.stage.length));
      this.release("");
      void this.commit(frames);
      return;
    }

    if (time - (frames.at(-1)?.time ?? 0) >= 50) {
      frames.push(capture(this.view, time));
    }
  }

  private async commit(track: CameraPose[]) {
    this.record.disabled = this.save.disabled = true;
    try {
      const camera = "Camera-" + String(shots(this.author.world).length + 1);
      await this.author.edit((builder) => {
        writeShot(builder, camera, track);
      });
      this.update();
      this.status.textContent = camera + " saved";
    } catch {
      this.status.textContent = "Camera could not be saved";
    } finally {
      this.record.disabled = this.save.disabled = false;
    }
  }
}

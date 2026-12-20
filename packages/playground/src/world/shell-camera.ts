import { phoneTrack, readPhoneFile } from "./phone-camera";
import { directionPanel } from "./camera-controls";
import { frameShot } from "./camera-framing";
import type { Direction } from "./camera-framing";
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

  private preview: CameraPose[] | undefined;

  private readonly direction = directionPanel((request) => {
    this.direct(request);
  });

  constructor(
    private readonly view: RoomView,
    private readonly stage: RoomStage,
  ) {
    this.direction.oninput = () => {
      if (this.preview) {
        this.release("Frame again to preview these angles.");
      }
    };
    this.select.setAttribute("aria-label", "Virtual camera");
    this.select.onchange = () => {
      this.choose();
    };
    this.panel.append(this.select);
    if (this.author.writable) {
      this.save.onclick = () => {
        void this.commit(this.preview ?? [capture(view, 0)]);
      };
      this.record.onclick = () => {
        this.toggle();
      };
      this.panel.append(this.save, this.record, this.phone());
    }
    this.panel.append(this.status);
    view.scene.onBeforeRenderObservable.add(() => {
      this.frame();
    });
    const free = () => {
      if (this.current || this.preview) {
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
    const movie = moviePanel({ view: this.view, stage: this.stage, selected: () => this.current });
    return this.author.writable ? [this.direction, ...movie] : movie;
  }

  private phone() {
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".json,application/json";
    const load = control("Preview phone move");
    load.onclick = () => {
      if (!this.phoneOpening()) {
        this.status.textContent = "Load performers and select a saved starting camera.";
        return;
      }
      file.click();
    };
    file.onchange = () => {
      const move = file.files?.item(0);
      file.value = "";
      if (move) {
        void this.loadMove(move);
      }
    };
    return load;
  }

  private phoneOpening() {
    if (
      !this.stage.length ||
      this.recording ||
      this.view.playing ||
      this.view.walking ||
      this.save.disabled
    ) {
      return undefined;
    }
    return this.current?.track[0];
  }

  private async loadMove(file: File) {
    const opening = this.phoneOpening();
    if (!opening) {
      this.status.textContent = "Load performers and select a saved starting camera.";
      return;
    }
    try {
      const data = await readPhoneFile(file);
      if (this.phoneOpening() !== opening) {
        throw new Error("Scene changed. Choose the camera again.");
      }
      const track = phoneTrack(data, opening, this.stage.length);
      this.release("Phone preview");
      this.preview = track;
      this.save.textContent = "Save phone move";
      this.stage.seekTo(0);
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : "Invalid camera file.";
    }
  }

  private direct(request: Direction) {
    if (this.view.walking || this.view.playing || this.recording || this.save.disabled) {
      this.status.textContent = "Stop walking, physics or recording first";
      return;
    }
    const { element, orbit } = this.view;
    this.release("");
    try {
      this.preview = frameShot(this.stage.bounds(request.subject), request, {
        fov: orbit.fov,
        aspect: element.width / element.height,
        near: orbit.minZ,
        duration: this.stage.length,
      });
      this.view.select("");
      this.save.textContent = "Save framing";
      this.status.textContent = request.subject + " preview";
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : "Cannot frame this view";
    }
  }

  private clearPreview() {
    this.preview = undefined;
    this.save.textContent = "Save angle";
  }

  update() {
    if (this.preview) {
      this.release("Scene updated. Frame again.");
    }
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
    this.clearPreview();
    this.update();
    this.view.select("");
    this.status.textContent = "";
  }

  private release(message: string) {
    this.clearPreview();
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
      return;
    }
    const track = this.preview ?? this.current?.track;
    if (track) {
      if (this.view.walking || this.view.playing) {
        this.release("");
        return;
      }
      show(this.view, angleAt(track, this.stage.elapsed));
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
      const directed = this.preview === track;
      const camera = "Camera-" + String(shots(this.author.world).length + 1);
      await this.author.edit((builder) => {
        writeShot(builder, camera, track);
      });
      this.update();
      if (directed) {
        this.select.value = camera + "/view";
        this.choose();
      }
      this.status.textContent = camera + " saved";
    } catch {
      this.status.textContent = "Camera could not be saved";
    } finally {
      this.record.disabled = this.save.disabled = false;
    }
  }
}

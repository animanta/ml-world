import type { ServerEvent } from "ml-collab-codec";
import { button, labeled, numberInput, options } from "./controls";
import { createPreview } from "./preview";
import { moveCamera, moveEntity } from "@canvas-ir/world-document";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { Preview } from "./preview";
import { RoomView, isRoom } from "./room-view";
import {
  PIECES,
  addPiece,
  physicsOf,
  recolor,
  remove,
  setPhysics,
  turn,
  yawOf,
} from "./room-shaping";
import type { Physics, Piece } from "./room-shaping";
import { PHYSICS, startHere, toggleWalk, togglePlay } from "./room-play";
import { ShellWorldAuthoring } from "./shell-authoring";
import type { WorldConnection } from "./shell-authoring";

type ConnectWorld = (options: {
  parentOrigin: string;
  onEvents: (events: unknown) => void;
}) => Promise<WorldConnection>;

type View = Preview | RoomView;

class ShellWorldEditor {
  private readonly title = document.createElement("h1");

  private readonly viewport = document.createElement("div");

  private readonly status = document.createElement("p");

  private readonly views = document.createElement("select");

  private readonly targets = document.createElement("select");

  private readonly xCoordinate = numberInput();

  private readonly yCoordinate = numberInput();

  private readonly zCoordinate = numberInput();

  private readonly yaw = numberInput();

  private readonly color = document.createElement("input");

  private readonly pieces = document.createElement("select");

  private readonly physics = document.createElement("select");

  private readonly playButton = button("Play", () => {
    void togglePlay(this.view, {
      world: this.authoring.world,
      selected: this.targets.value,
      button: this.playButton,
      status: this.status,
    });
  });

  private readonly walkButton = button("Walk", () => {
    toggleWalk(this.view, {
      world: this.authoring.world,
      button: this.walkButton,
      status: this.status,
    });
  });

  private readonly startButton = button("Start here", () => {
    const { write, message } = startHere(this.view, this.authoring.world);
    this.status.textContent = message;
    if (write) {
      void this.run(write, message);
    }
  });

  private readonly save = button("Save place", () => {
    void this.persistPlace();
  });

  private readonly removeButton = button("Remove", () => {
    void this.removeSelected();
  });

  private view?: View;

  constructor(private readonly authoring: ShellWorldAuthoring) {
    this.status.setAttribute("role", "status");
    this.color.type = "color";
    this.color.addEventListener("change", () => {
      void this.persistColor();
    });
    this.views.addEventListener("change", () => {
      this.draw();
    });
    this.targets.addEventListener("change", () => {
      this.showPlace();
    });
    this.viewport.addEventListener("click", (event) => {
      this.pickAt(event);
    });
    for (const [value, label] of PHYSICS) {
      this.physics.append(new Option(label, value));
    }
    this.physics.addEventListener("change", () => {
      void this.persistPhysics();
    });
    for (const [value, piece] of Object.entries(PIECES)) {
      this.pieces.append(new Option(piece.label, value));
    }
    document.body.append(
      this.title,
      labeled("View", this.views),
      this.playButton,
      this.walkButton,
      this.viewport,
      this.status,
    );
    if (authoring.writable) {
      this.appendControls();
    }
    this.render();
  }

  receive(events: ServerEvent[]): void {
    this.authoring.receive(events);
    this.render();
  }

  private appendControls(): void {
    const add = button("Add", () => {
      void this.addPiece();
    });
    document.body.append(
      labeled("Entity or camera", this.targets),
      labeled("X", this.xCoordinate),
      labeled("Y", this.yCoordinate),
      labeled("Z", this.zCoordinate),
      labeled("Turn (degrees)", this.yaw),
      this.save,
      this.startButton,
      labeled("Color", this.color),
      labeled("When playing", this.physics),
      this.removeButton,
      labeled("New piece", this.pieces),
      add,
    );
  }

  private render(): void {
    const world = this.authoring.world;
    this.title.textContent = `World: ${world.id}`;
    const view = this.views.value;
    const target = this.targets.value;
    options(this.views, world.views.keys(), "Overview");
    options(this.targets, [...world.entities.keys(), ...world.cameras.keys()], "Choose a target");
    this.views.value = world.views.has(view) ? view : "";
    this.targets.value = world.entities.has(target) || world.cameras.has(target) ? target : "";
    this.showPlace();
  }

  private showPlace(): void {
    const position = this.target()?.position;
    this.xCoordinate.value = position ? String(position.x) : "";
    this.yCoordinate.value = position ? String(position.y) : "";
    this.zCoordinate.value = position?.z === undefined ? "" : String(position.z);
    this.zCoordinate.disabled = this.authoring.world.space === "2d";
    this.save.disabled = !position;
    this.showLook();
    this.draw();
  }

  /** The selected entity's turn and color, where it has them. */
  private showLook(): void {
    const entity = this.authoring.world.entities.get(this.targets.value);
    const flat = this.authoring.world.space === "2d";
    this.yaw.value = entity && !flat ? String(yawOf(entity.rotation)) : "";
    this.yaw.disabled = !entity || flat;
    const color = entity?.parameters?.color;
    const colored = typeof color === "string";
    this.color.disabled = !colored;
    this.color.value = colored ? color : "#000000";
    this.removeButton.disabled = !entity;
    this.showPhysics(colored && !flat);
  }

  private showPhysics(shaped: boolean): void {
    const id = this.targets.value;
    this.physics.disabled = !shaped;
    this.physics.value = shaped ? physicsOf(this.authoring.world, id) : "none";
  }

  private target() {
    const { entities, cameras } = this.authoring.world;
    const id = this.targets.value;
    return entities.get(id) ?? cameras.get(id);
  }

  private draw(): void {
    const world = this.authoring.world;
    if (isRoom(world)) {
      this.drawRoom(world);
      return;
    }
    this.view?.dispose();
    const preview = createPreview(world);
    this.view = preview;
    preview.show(world, world.views.get(this.views.value)?.cameraId, this.targets.value);
    this.viewport.replaceChildren(preview.element);
  }

  private drawRoom(world: WorldSnapshot): void {
    if (!(this.view instanceof RoomView)) {
      this.view?.dispose();
      this.view = new RoomView();
      this.viewport.replaceChildren(this.view.element);
    }
    try {
      this.view.show(world, this.targets.value);
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  private pickAt(event: MouseEvent): void {
    if (this.view instanceof RoomView && this.view.playing) {
      this.view.push(event);
      return;
    }
    const id = this.view?.pick(event) ?? "";
    if (id && id !== this.targets.value) {
      this.targets.value = id;
      this.showPlace();
    }
  }

  private async run(
    write: Parameters<ShellWorldAuthoring["edit"]>[0],
    done: string,
  ): Promise<boolean> {
    try {
      await this.authoring.edit(write);
      this.render();
      this.status.textContent = done;
      return true;
    } catch (error) {
      this.render();
      const reason = error instanceof Error ? error.message : String(error);
      this.status.textContent = `Not saved: ${reason}`;
      return false;
    }
  }

  private async persistPlace(): Promise<void> {
    const id = this.targets.value;
    const x = this.xCoordinate.valueAsNumber;
    const y = this.yCoordinate.valueAsNumber;
    const z = this.zCoordinate.valueAsNumber;
    if (!this.target() || !Number.isFinite(x) || !Number.isFinite(y)) {
      this.status.textContent = "Enter a valid position.";
      return;
    }
    const position = { x, y, ...(Number.isFinite(z) ? { z } : {}) };
    const camera = this.authoring.world.cameras.has(id);
    const yaw = this.yaw.valueAsNumber;
    this.save.disabled = true;
    await this.run((builder) => {
      if (camera) {
        moveCamera(builder, id, position);
        return;
      }
      moveEntity(builder, id, position);
      if (!this.yaw.disabled && Number.isFinite(yaw)) {
        turn(id, yaw)(builder);
      }
    }, "World saved.");
  }

  private async persistPhysics(): Promise<void> {
    const id = this.targets.value;
    const physics = this.physics.value as Physics;
    await this.run(setPhysics(this.authoring.world, id, physics), "Saved how it plays.");
  }

  private async persistColor(): Promise<void> {
    const id = this.targets.value;
    await this.run(recolor(this.authoring.world, id, this.color.value), "Color saved.");
  }

  private async removeSelected(): Promise<void> {
    const id = this.targets.value;
    if (await this.run(remove(id), `Removed ${id}.`)) {
      this.targets.value = "";
      this.showPlace();
    }
  }

  private async addPiece(): Promise<void> {
    const piece = this.pieces.value as Piece;
    const height = piece === "lamp" ? 2.5 : 0.5;
    const added = addPiece(this.authoring.world, piece, { x: 0, y: height, z: 0 });
    if (await this.run(added.write, `Added ${added.id}.`)) {
      this.targets.value = added.id;
      this.showPlace();
    }
  }
}

export async function openShellWorld(connect: ConnectWorld): Promise<void> {
  const parentOrigin = document.querySelector<HTMLMetaElement>(
    'meta[name="shell-origin"]',
  )?.content;
  if (!parentOrigin) {
    throw new Error("Missing Shell origin");
  }
  const pending: ServerEvent[][] = [];
  let deliver = (events: ServerEvent[]) => {
    pending.push(events);
  };
  const connection = await connect({
    parentOrigin,
    onEvents: (events) => {
      if (Array.isArray(events)) {
        deliver(events as ServerEvent[]);
      }
    },
  });
  const editor = new ShellWorldEditor(new ShellWorldAuthoring(connection));
  for (const events of pending) {
    editor.receive(events);
  }
  deliver = (events) => {
    editor.receive(events);
  };
}

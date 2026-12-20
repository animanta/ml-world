import { stagePanel } from "./shell-stage";
import { addLabel } from "./shell-formats";
import { tools } from "./shell-tools";
import { roomLocations } from "./shell-locations";
import { previewTexture } from "./shell-texture";
import type { ServerEvent } from "ml-collab-codec";
import { startHere, toggleWalk, togglePlay } from "./room-play";
import { RoomView } from "./room-view";
import type { ShellWorldAuthoring } from "./shell-authoring";
import { opening } from "./shell-readiness";
import { received } from "./shell-handoff";
import { ShellDocuments } from "./shell-mounts";
import { RoomMounts } from "./shell-room-mounts";

function control(text: string, run: () => void): HTMLButtonElement {
  const made = document.createElement("button");
  made.type = "button";
  made.textContent = text;
  made.addEventListener("click", run);
  return made;
}

class ShellRoom {
  private selected = "";

  private readonly view = new RoomView();

  private readonly performers: ReturnType<typeof stagePanel>;

  private readonly status = document.createElement("p");

  private readonly walkButton = control("Walk", () => {
    toggleWalk(this.view, this.controls(this.walkButton));
  });

  private readonly playButton = control("Play", () => {
    void togglePlay(this.view, { ...this.controls(this.playButton), selected: this.selected });
  });

  private readonly startButton = control("Start here", () => {
    const { write, message } = startHere(this.view, this.authoring.world);
    this.status.textContent = message;
    if (write) {
      void this.authoring.edit(write).catch((error: unknown) => {
        this.status.textContent = `Not saved: ${error instanceof Error ? error.message : String(error)}`;
      });
    }
  });

  private readonly mounts: RoomMounts | undefined;

  private readonly boardButton = control(addLabel(), () => {
    this.status.textContent = "Choose a document in Animanta.";
    void this.mounts?.add(this.view.facingSpot()).catch((error: unknown) => {
      this.status.textContent = `Not added: ${error instanceof Error ? error.message : String(error)}`;
    });
  });

  constructor(
    private readonly authoring: ShellWorldAuthoring,
    documents: ShellDocuments | undefined,
  ) {
    const bar = document.createElement("div");
    bar.className = "room-bar";
    bar.append(this.walkButton, this.playButton);
    if (authoring.writable) {
      bar.append(this.startButton);
    }
    this.mounts = documents && this.mountsIn(documents);
    this.performers = stagePanel(this.view, this.mounts);
    this.mountControls(bar);
    bar.append(this.performers.panel, this.performers.cinema.panel);
    this.status.className = "room-status";
    this.status.setAttribute("role", "status");
    this.view.element.className = "room-view";
    this.view.element.addEventListener("click", (event) => {
      if (this.view.playing) {
        this.view.push(event);
      } else {
        this.selected = this.view.pick(event);
        this.view.select(this.selected);
        tools.navigation.activate(this.selected);
      }
    });
    document.body.replaceChildren(this.view.element, bar, this.status);
    this.connectTools();
    window.addEventListener("pagehide", () => this.mounts?.dispose(), { once: true });
    this.fitCanvas();
    this.draw();
    this.view.afterFirstFrame(() => {
      opening.ready();
    });
  }

  // The board stylesheet is re-enabled during the transition into a room.
  // Its final canvas size can arrive after the initial window resize.
  private fitCanvas() {
    const fit = () => {
      this.view.resize();
    };
    window.addEventListener("resize", fit);
    const size = new ResizeObserver(fit);
    size.observe(this.view.element);
    window.addEventListener(
      "pagehide",
      () => {
        size.disconnect();
        window.removeEventListener("resize", fit);
      },
      { once: true },
    );
    fit();
  }

  private mountControls(bar: HTMLDivElement) {
    if (this.mounts && this.authoring.writable) {
      bar.append(this.boardButton);
    }
    if (this.mounts) {
      bar.append(this.mounts.actions.button);
    }
  }

  private connectTools() {
    const navigation = tools.attach({
      canvas: () => this.view.element,
      preview: (image) => previewTexture(this.view.meshes.get(this.selected), image),
    });
    navigation.jump = (key) => {
      if (!this.view.jump(this.authoring.world, key)) {
        return false;
      }
      this.selected = key;
      return true;
    };
  }

  receive(events: ServerEvent[]): void {
    this.authoring.receive(events);
    this.draw();
  }

  private controls(button: HTMLButtonElement) {
    return { world: this.authoring.world, button, status: this.status };
  }

  /** Boards in this room, opened through Shell; they redraw the room when one opens or changes. */
  private mountsIn(documents: ShellDocuments): RoomMounts {
    const redraw = () => {
      this.draw();
    };
    documents.changed = redraw;
    const say = (message: string) => {
      this.status.textContent = message;
    };
    return new RoomMounts({ view: this.view, authoring: this.authoring, documents }, say, redraw);
  }

  private draw(): void {
    try {
      const { world } = this.authoring;
      this.view.show(world, this.selected);
      tools.navigation.update(roomLocations(world));
      this.mounts?.show(world);
      this.performers.update();
      this.performers.cinema.update();
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : String(error);
    }
  }
}

const { authoring, deliverTo, mount, parentOrigin } = received();

const room = new ShellRoom(authoring, mount && new ShellDocuments(mount, parentOrigin));
deliverTo((events) => {
  room.receive(events);
});

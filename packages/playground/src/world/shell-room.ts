// The Animanta editor's 3D room, for a 3D World: the room
// fills the frame, with Walk and Play over it, and Start here for a writer
// while walking. Clicking a piece while playing pushes it. Nothing else
// surrounds the room.
import type { ServerEvent } from "ml-collab-codec";
import { startHere, toggleWalk, togglePlay } from "./room-play";
import { RoomView } from "./room-view";
import type { ShellWorldAuthoring } from "./shell-authoring";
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
  private readonly view = new RoomView();

  private readonly status = document.createElement("p");

  private readonly walkButton = control("Walk", () => {
    toggleWalk(this.view, this.controls(this.walkButton));
  });

  private readonly playButton = control("Play", () => {
    void togglePlay(this.view, { ...this.controls(this.playButton), selected: "" });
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

  private readonly boardButton = control("Add board", () => {
    this.status.textContent = "Choose a World in Animanta to stand here as a board.";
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
    if (this.mounts && authoring.writable) {
      bar.append(this.boardButton);
    }
    this.status.className = "room-status";
    this.status.setAttribute("role", "status");
    this.view.element.className = "room-view";
    this.view.element.addEventListener("click", (event) => {
      if (this.view.playing) {
        this.view.push(event);
      }
    });
    document.body.replaceChildren(this.view.element, bar, this.status);
    const fit = () => {
      this.view.resize();
    };
    window.addEventListener("resize", fit);
    fit();
    this.draw();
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
      this.view.show(world, "");
      this.mounts?.show(world);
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

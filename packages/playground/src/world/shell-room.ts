// The Animanta editor's room script, `room.js`, for a 3D World: the room
// fills the frame, with Walk and Play over it, and Start here for a writer
// while walking. Clicking a piece while playing pushes it. Nothing else
// surrounds the room.
import type { ServerEvent } from "ml-collab-codec";
import { startHere, toggleWalk, togglePlay } from "./room-play";
import { RoomView } from "./room-view";
import type { ShellWorldAuthoring } from "./shell-authoring";
import { received } from "./shell-handoff";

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

  constructor(private readonly authoring: ShellWorldAuthoring) {
    const bar = document.createElement("div");
    bar.className = "room-bar";
    bar.append(this.walkButton, this.playButton);
    if (authoring.writable) {
      bar.append(this.startButton);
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

  private draw(): void {
    try {
      this.view.show(this.authoring.world, "");
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : String(error);
    }
  }
}

const { authoring, deliverTo } = received();

const room = new ShellRoom(authoring);
deliverTo((events) => {
  room.receive(events);
});

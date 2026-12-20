import { deskControls, refreshControls, panelSelection } from "./desk-transform";
import { addLabel } from "./shell-formats";
import { moveEntity } from "@canvas-ir/world-document";
import type { Board } from "@canvas-ir/toolkit";
import { addView } from "./desk-anchors";
import { DeskLayer } from "./desk-layer";
import { received } from "./shell-handoff";
import { ShellDocuments } from "./shell-mounts";
import { RoomMounts } from "./shell-room-mounts";
import type { MountDrop } from "./mount-layer";

export function deskMounts(board: Board, prepare: () => Promise<void>, refresh: () => void) {
  const { authoring, mount, parentOrigin, deliverTo } = received();
  deliverTo((events) => {
    authoring.receive(events);
  });
  if (!mount) {
    authoring.changed = refresh;
    return () => {
      authoring.changed = undefined;
    };
  }
  const documents = new ShellDocuments(mount, parentOrigin);
  const messages = feedback();

  const controls = deskControls(authoring, redraw, messages.report);
  const view = deskView(board, { redraw, controls }, messages.report);
  const host = new RoomMounts({ view, authoring, documents, prepare }, messages.say, redraw);
  function redraw() {
    host.show(authoring.world);
    refreshControls(controls, authoring);
  }
  documents.changed = redraw;
  authoring.changed = () => {
    refresh();
    redraw();
  };
  if (authoring.writable) {
    addControl(board, host, messages);
  }
  document.querySelector(".playground-links")?.append(host.actions.button);
  redraw();
  const dispose = () => {
    authoring.changed = undefined;
    controls.remove();
    host.dispose();
  };
  window.addEventListener("pagehide", dispose, { once: true });
  return dispose;
}

function addControl(
  board: Board,
  host: RoomMounts,
  { status, say, report }: ReturnType<typeof feedback>,
) {
  const add = document.createElement("button");
  add.type = "button";
  add.textContent = addLabel();
  add.addEventListener("click", () => {
    const position = board.router.toWorld({ x: innerWidth / 2, y: innerHeight / 2 });
    add.disabled = true;
    say("Choose a document");
    void host
      .add({ position, rotation: { angle: 0 } })
      .catch(report)
      .finally(() => {
        add.disabled = false;
      });
  });
  document.querySelector(".playground-links")?.append(add, status);
}

function feedback() {
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  const say = (message: string) => {
    status.textContent = message;
  };
  const report = (error: unknown) => {
    say(error instanceof Error ? error.message : String(error));
  };
  return { status, say, report };
}

function deskView(
  board: Board,
  { redraw, controls }: { redraw: () => void; controls: HTMLDetailsElement },
  report: (error: unknown) => void,
) {
  const { authoring } = received();
  return {
    reveal: board.reveal.bind(board),
    width: () =>
      Math.min(420, innerWidth * 0.65, innerHeight * 0.65) / Math.hypot(board.view.a, board.view.b),
    mounts: (drop: (event: MountDrop) => void) =>
      new DeskLayer(board, {
        ...panelSelection(controls, board.render.bind(board)),
        drop,
        reveal: board.reveal.bind(board),
        addView: (request) => {
          void addView(authoring, request).catch(report).finally(redraw);
        },
        move: (entity, position) => {
          void authoring
            .edit((builder) => {
              moveEntity(builder, entity.id, position);
            })
            .catch(report)
            .finally(redraw);
        },
      }),
  };
}

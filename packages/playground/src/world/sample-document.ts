import { graphLayout } from "./graph-document";
import { samples } from "./desk-demos";
import { openWorldSource, projectWorld } from "@canvas-ir/world-document";
import type { ChangeBuilder } from "ml-collab-codec";
import { emptyLayout } from "./board-state";
import { saveBoardLayout } from "./board-source";
import { isUntouched } from "./shell-board";
import { syncWorld } from "./world-sync";

const choices = new Map(samples).set("graph", "Force graph");

export function startSample(builder: ChangeBuilder, name: string) {
  const current = projectWorld(builder.current());
  if (!choices.has(name) || !current.ok || !isUntouched(current.value)) {
    throw new Error("Choose a sample in a new, untouched World.");
  }
  const layout = name === "graph" ? graphLayout() : windowLayout(name);
  const source = openWorldSource(saveBoardLayout(layout));
  if (!source.ok) {
    throw new Error("Could not create the sample World");
  }
  syncWorld(builder, source.value);
}

function windowLayout(name: string) {
  const layout = emptyLayout();
  layout.inventory = true;
  layout.drawings = [];
  if (name === "paint") {
    layout.paintFills = {};
  }
  layout.windows[name] = { x: 0, y: 0 };
  layout.icons[name] = { x: -230, y: 0 };
  layout.openDemos = { [name]: true };
  return layout;
}

export function sampleButton(start: (name: string) => void) {
  const button = document.createElement("button");
  button.textContent = "Sample document";
  button.onclick = () => {
    const dialog = document.createElement("dialog");
    dialog.className = "mount-views";
    dialog.setAttribute("aria-label", "Sample document");
    const title = document.createElement("strong");
    title.textContent = "Start this World with one sample";
    dialog.append(title);
    for (const [name, label] of choices) {
      const pick = document.createElement("button");
      pick.textContent = label;
      pick.onclick = () => {
        dialog.close(name);
      };
      dialog.append(pick);
    }
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.onclick = () => {
      dialog.close();
    };
    dialog.append(cancel);
    dialog.onclose = () => {
      dialog.remove();
      if (choices.has(dialog.returnValue)) {
        start(dialog.returnValue);
      }
    };
    document.body.append(dialog);
    dialog.showModal();
  };
  return button;
}

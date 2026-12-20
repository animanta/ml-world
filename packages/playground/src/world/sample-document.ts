import { startMotion } from "./motion-sample";
import { courseSource } from "../game-course";
import { PELICAN_COURSE } from "../pelican-course";
import { initialMachine, machineName } from "./machine-sample";
import { batch } from "../physics-demo";
import { sandboxNodes } from "../physics-scene";
import { graphLayout } from "./graph-document";
import { samples } from "./desk-demos";
import { openWorldSource, projectWorld } from "@canvas-ir/world-document";
import type { ChangeBuilder } from "ml-collab-codec";
import { emptyLayout } from "./board-state";
import { saveBoardLayout } from "./board-source";
import { isUntouched } from "./shell-board";
import { syncWorld } from "./world-sync";

const choices = new Map(samples)
  .set("graph", "Force graph")
  .set("machine", machineName)
  .set("ride", "Pelican Ride")
  .set("motion", "Motion take");

export function startSample(builder: ChangeBuilder, name: string) {
  const current = projectWorld(builder.current());
  if (!choices.has(name) || !current.ok || !isUntouched(current.value)) {
    throw new Error("Choose a sample in a new, untouched World.");
  }
  if (name === "motion") {
    startMotion(builder);
    return;
  }
  const source = openWorldSource(sampleFile(name));
  if (!source.ok) {
    throw new Error("Could not create the sample World");
  }
  syncWorld(builder, source.value);
}

function sampleFile(name: string) {
  if (name === "ride") {
    return courseSource(PELICAN_COURSE);
  }
  if (name === "machine") {
    return initialMachine();
  }
  return saveBoardLayout(name === "graph" ? graphLayout() : windowLayout(name));
}

function windowLayout(name: string) {
  const layout = emptyLayout();
  layout.inventory = true;
  layout.drawings = [];
  if (name === "paint") {
    layout.paintFills = {};
  }
  if (name === "physics") {
    layout.preserved = { nodes: sandboxNodes(batch(18)) };
  }
  const at = { x: 0, y: 0 };
  layout.windows[name] = at;
  layout.icons[name] = { x: at.x - 230, y: at.y };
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

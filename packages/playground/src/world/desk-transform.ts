import { removeControl } from "./desk-remove";
import { deskExtent } from "./mount-placement";
import {
  mountsOf,
  sizeEntity,
  setEntityParameters,
  turnEntity,
  turnOf,
} from "@canvas-ir/world-document";
import type { WorldEntity } from "@canvas-ir/world-document";
import type { ShellWorldAuthoring } from "./shell-authoring";

/** Desk zoom affects the host's picture and picking, never the source document. */
export function deskScale(entity: WorldEntity): number {
  const value = entity.parameters?.deskScale;
  return typeof value === "number" && value >= 0.125 && value <= 8 ? value : 1;
}

const transforms = {
  Smaller: { factor: 0.8, angle: 0 },
  Larger: { factor: 1.25, angle: 0 },
  "Turn left": { factor: 1, angle: -Math.PI / 12 },
  "Turn right": { factor: 1, angle: Math.PI / 12 },
};

export function deskControls(
  authoring: ShellWorldAuthoring,
  redraw: () => void,
  report: (error: unknown) => void,
) {
  const panel = document.createElement("details");
  panel.className = "world-tools desk-transform";
  const summary = document.createElement("summary");
  summary.textContent = "Arrange";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Mounted document");
  panel.append(summary, select);
  for (const [label, transform] of Object.entries(transforms)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => {
      const entity = mountsOf(authoring.world).get(select.value)?.entity;
      if (entity) {
        void transformPanel(authoring, entity, transform).catch(report).finally(redraw);
      }
    };
    panel.append(button);
  }
  panel.append(
    removeControl(authoring, select, (error) => {
      if (error) {
        report(error);
      }
      redraw();
    }),
  );
  document.body.append(panel);
  return panel;
}

export function panelSelection(panel: HTMLDetailsElement, render: () => void) {
  const select = panel.querySelector("select");
  panel.ontoggle = render;
  panel.onchange = render;
  return {
    selected: () => (panel.open ? select?.value : undefined),
    choose(id: string) {
      if (!select || panel.hidden) {
        return;
      }
      select.value = id;
      panel.open = true;
      render();
    },
  };
}

export function refreshControls(panel: HTMLElement, authoring: ShellWorldAuthoring) {
  const select = panel.querySelector("select");
  if (!select) {
    return;
  }
  const current = select.value;
  const mounts = mountsOf(authoring.world);
  panel.hidden = !authoring.writable || !mounts.size;
  select.replaceChildren();
  for (const [id, { entity }] of mounts) {
    const scale = Math.round(deskScale(entity) * 100);
    const angle = Math.round((turnOf(entity.rotation) * 180) / Math.PI);
    select.add(
      new Option(`${id} · ${String(scale)}% · ${String(angle)}°`, id, false, current === id),
    );
  }
}

async function transformPanel(
  authoring: ShellWorldAuthoring,
  entity: WorldEntity,
  { angle, factor }: { angle: number; factor: number },
) {
  await authoring.edit((builder) => {
    if (angle) {
      turnEntity(builder, entity.id, { angle: turnOf(entity.rotation) + angle });
    } else {
      const scale = Math.max(0.125, Math.min(8, deskScale(entity) * factor));
      if (entity.extent) {
        sizeEntity(builder, entity.id, deskExtent(entity.extent, scale / deskScale(entity)));
      }
      setEntityParameters(builder, entity.id, {
        ...entity.parameters,
        deskScale: scale,
      });
    }
  });
}

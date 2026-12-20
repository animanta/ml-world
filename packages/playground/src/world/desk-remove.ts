import { mountsOf, PLACEMENT_KIND, removeEntity } from "@canvas-ir/world-document";
import type { Mount } from "@canvas-ir/world-document";
import type { ChangeBuilder } from "ml-collab-codec";
import type { ShellWorldAuthoring } from "./shell-authoring";

function placementsOnly(builder: ChangeBuilder, mount: Mount) {
  const panel = builder.read(mount.entity.id);
  if (
    panel?.tag !== "entity" ||
    panel.props.document !== mount.ref.id ||
    panel.props.component !== mount.element.id
  ) {
    return false;
  }
  const placements = new Set([...mount.placements.values()].map((item) => item.entityId));
  return panel.children.every((id) => {
    const row = builder.read(id);
    return placements.has(id) && row?.props.kind === PLACEMENT_KIND && !row.children.length;
  });
}

/** Only the host's panel and its overrides go away. Other views may still need the reference. */
export function removePanel(builder: ChangeBuilder, mount: Mount) {
  const reference = builder.read(mount.ref.id);
  if (
    reference?.tag !== "document" ||
    reference.props.target !== mount.ref.target ||
    !placementsOnly(builder, mount)
  ) {
    throw new Error("The view changed or contains other objects. Check it before removing.");
  }
  removeEntity(builder, mount.entity.id);
  const needed = [...builder.current().values()].some(
    (row) => row.tag === "entity" && row.props.document === mount.ref.id,
  );
  if (!needed) {
    builder.deleteNode(mount.ref.id);
  }
}

function removalDialog(mount: Mount) {
  const dialog = document.createElement("dialog");
  dialog.className = "mount-views";
  dialog.setAttribute("aria-label", "Remove view");
  const message = document.createElement("p");
  message.textContent = "Remove this view from the desk? The source document stays in Materials.";
  if (mount.placements.size) {
    message.textContent += " Items carried off this view will also leave the desk.";
  }
  const keep = document.createElement("button");
  keep.textContent = "Cancel";
  keep.onclick = () => {
    dialog.close();
  };
  const remove = document.createElement("button");
  remove.textContent = "Remove from desk";
  remove.onclick = () => {
    dialog.close("remove");
  };
  dialog.append(message, keep, remove);
  document.body.append(dialog);
  return new Promise<boolean>((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "remove");
    };
    dialog.showModal();
  });
}

export function removeControl(
  authoring: ShellWorldAuthoring,
  select: HTMLSelectElement,
  done: (error?: unknown) => void,
) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Remove view";
  button.onclick = () => {
    const mount = mountsOf(authoring.world).get(select.value);
    if (!mount) {
      return;
    }
    void removalDialog(mount)
      .then(async (confirmed) => {
        if (confirmed) {
          await authoring.edit((builder) => {
            removePanel(builder, mount);
          });
          done();
        }
      })
      .catch(done);
  };
  return button;
}

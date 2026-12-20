import { projectWorld, removeEntity } from "@canvas-ir/world-document";
import type { ChangeBuilder } from "ml-collab-codec";
import { isUntouched } from "./shell-board";

/** The World Animanta creates for a new document, the editor release's seed. */
export const NEW_WORLD =
  '<world id="new-world" version="5" space="3d"><entity id="stage" kind="table" position.x="0" position.y="0" /></world>';

/** Scene authoring is only available before the desk has been saved. */
export function startScene(builder: ChangeBuilder): void {
  const current = projectWorld(builder.current());
  if (!current.ok || !isUntouched(current.value)) {
    throw new Error(
      "This World has already been edited. Use View in 3D to keep working on the desk.",
    );
  }
  removeEntity(builder, "stage");
}

import { groupMemberId, RecordingContext } from "canvas-ir";
import type { Scene } from "canvas-ir";

export function markOverflow(scene: Scene, root: string): void {
  const bounds = scene.bounds(root, "geometry");
  if (!bounds) {
    return;
  }
  const id = groupMemberId(root, "text-overflow");
  const recorder = new RecordingContext();
  recorder.beginGroup({
    id,
    meta: { role: "status", label: "Sample text is clipped. Adjust the text or its size." },
  });
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height + 5;
  recorder.fillStyle = "#9a3412";
  recorder.font = "600 14px sans-serif";
  recorder.textAlign = "center";
  recorder.textBaseline = "top";
  recorder.fillText("Text clipped", x, y);
  recorder.endGroup();
  scene.replaceGroup(id, recorder.getDocument(), { parent: root });
}

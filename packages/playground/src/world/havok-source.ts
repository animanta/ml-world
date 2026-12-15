// Where the Playground's physics engine comes from: Havok's WebAssembly, a file
// beside the page. In the Animanta editor release it is release data, which
// the editor's fetch serves (release-data.ts).
import HavokPhysics from "@babylonjs/havok";
import havokWasm from "@babylonjs/havok/lib/esm/HavokPhysics.wasm" with { type: "file" };

export function loadHavok(): ReturnType<typeof HavokPhysics> {
  return HavokPhysics({ locateFile: () => havokWasm });
}

// Where the room view's physics engine comes from. On Playground pages Havok's
// WebAssembly is a file beside the page. The Animanta editor release cannot
// fetch, so its build swaps this module for one that carries the bytes inline.
import HavokPhysics from "@babylonjs/havok";
import havokWasm from "@babylonjs/havok/lib/esm/HavokPhysics.wasm" with { type: "file" };

export function loadHavok(): ReturnType<typeof HavokPhysics> {
  return HavokPhysics({ locateFile: () => havokWasm });
}

// A small element to pack and load in tests: it mounts any `example.score`
// document as an empty stage.
import type { ElementPackage } from "../src/mounts";

export const sampleElement: ElementPackage = {
  declaration: { name: "example.stage", declaration: "1.0.0", implementation: "1.0.0" },
  formats: ["example.score"],
  modes: ["edit", "present"],
  mount: () => ({
    space: () => ({ x: 1, y: 1 }),
    nodes: () => [],
    edit: () => ({ ok: false, reason: "The stage is empty" }),
    dispose: () => undefined,
  }),
};

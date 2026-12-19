import type { ElementPackage, WorldProvider } from "../src/index";

const format = "runtime-gauge";

function view(name: string, width: number): ElementPackage {
  return {
    declaration: { name, declaration: "1.0.0", implementation: "1.0.0" },
    modes: ["edit", "present"],
    formats: ["example.gauge", format],
    mount: ({ document }) => ({
      space: () => ({ x: width, y: 1 }),
      nodes: () => [
        {
          id: "value",
          label: JSON.stringify(document.table().get("$root")?.props.value),
          position: { x: 0, y: 0 },
          extent: { x: width, y: 1 },
          move: "fixed",
        },
      ],
      edit: () => ({ ok: false, reason: "Display only" }),
      dispose() {},
    }),
  };
}

export const dial = view("example.dial", 1);

export function createWorldProvider(): WorldProvider {
  return {
    format,
    kind: "gauge",
    deskUnitsPerMeter: 100,
    pair: { formatId: format, schemaVersion: "1" },
    definition: {
      id: format,
      version: "1",
      rootTag: "gauge",
      components: {
        gauge: {
          identity: "stable",
          content: { mode: "none" },
          props: { type: "object", properties: { value: { type: "number" } } },
        },
      },
    },
    element: dial,
    elements: [dial, view("example.strip", 2)],
  };
}

import type { Direction } from "./camera-framing";

function degrees(name: string, [minimum, maximum]: [number, number], initial: number) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "number";
  input.required = true;
  input.min = String(minimum);
  input.max = String(maximum);
  input.step = "any";
  input.value = String(initial);
  label.append(name + " ° ", input);
  return { label, input };
}

export function directionPanel(direct: (direction: Direction) => void) {
  const panel = document.createElement("details");
  const title = document.createElement("summary");
  title.textContent = "Direct camera";
  const hint = document.createElement("p");
  hint.textContent =
    "Preview the full take. Set orbit to zero for a still. Frame again after changing angles.";
  const fields = document.createElement("div");
  const azimuth = degrees("Azimuth", [-180, 180], 180);
  const elevation = degrees("Elevation", [0, 80], 8);
  const sweep = degrees("Orbit", [-360, 360], 0);
  fields.append(azimuth.label, elevation.label, sweep.label);
  const controls = document.createElement("div");
  for (const subject of ["Both", "Lead", "Partner"] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Frame " + subject;
    button.onclick = () => {
      if ([azimuth, elevation, sweep].every((field) => field.input.reportValidity())) {
        direct({
          subject,
          azimuth: azimuth.input.valueAsNumber,
          elevation: elevation.input.valueAsNumber,
          sweep: sweep.input.valueAsNumber,
        });
      }
    };
    controls.append(button);
  }
  panel.append(title, hint, fields, controls);
  return panel;
}

// Shell supplies stroke, size and theme color on a 24 × 24 grid.
export const worldIcons = {
  globe:
    "M12 2C17.5 2 22 6.5 22 12C22 17.5 17.5 22 12 22C6.5 22 2 17.5 2 12C2 6.5 6.5 2 12 2ZM12 2C6 6 6 18 12 22C18 18 18 6 12 2ZM2 12H22",
  group: "M3 3H15V8H21V21H8V15H3ZM8 15V8H15",
  text: "M4 7V4H20V7M12 4V20M8 20H16",
  picture: "M3 4H21V20H3ZM3 16L9 10L14 15L17 12L21 16M15 8H17",
  control: "M3 7H8M12 7H21M8 4H12V10H8ZM3 17H13M17 17H21M13 14H17V20H13Z",
  grid: "M3 4H21V20H3ZM3 10H21M10 4V20",
  view: "M2 12Q12 1 22 12Q12 23 2 12ZM12 9C16 9 16 15 12 15C8 15 8 9 12 9Z",
  camera: "M2 6H15V18H2ZM15 10L22 6V18L15 14",
  mesh: "M12 2L21 7V17L12 22L3 17V7ZM3 7L12 12L21 7M12 12V22",
  light:
    "M12 7C19 7 19 17 12 17C5 17 5 7 12 7ZM12 2V4M12 20V22M2 12H4M20 12H22M5 5L6 6M18 18L19 19M5 19L6 18M18 6L19 5",
  mount: "M3 3H21V17H3ZM8 21H16M12 17V21M7 13L15 7M10 7H15V12",
};

const roles = new Map<string, keyof typeof worldIcons>([
  ["text", "text"],
  ["textbox", "text"],
  ["img", "picture"],
  ["figure", "picture"],
  ["slider", "control"],
  ["button", "control"],
  ["grid", "grid"],
  ["rowgroup", "grid"],
  ["row", "grid"],
  ["columnheader", "grid"],
]);

export function boardIcon(role: string) {
  return roles.get(role) ?? "group";
}

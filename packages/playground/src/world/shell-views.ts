import type { ElementPackage } from "@canvas-ir/world-document";
import type { Provider } from "./shell-formats";

function label(element: ElementPackage) {
  const name = element.declaration.name.split(".").at(-1) ?? "";
  return (name.charAt(0).toUpperCase() + name.slice(1)).replaceAll("-", " ");
}

export function chooseView(provider: Provider): Promise<ElementPackage | undefined> {
  if (provider.elements.length === 1 || typeof document === "undefined") {
    return Promise.resolve(provider.element);
  }
  const dialog = document.createElement("dialog");
  dialog.className = "mount-views";
  dialog.setAttribute("aria-label", "Choose a view");
  const title = document.createElement("strong");
  title.textContent = "Choose a view";
  dialog.append(title);
  for (const view of provider.elements) {
    const button = document.createElement("button");
    button.textContent = label(view);
    button.onclick = () => {
      dialog.close(view.declaration.name);
    };
    dialog.append(button);
  }
  const cancel = document.createElement("button");
  cancel.textContent = "Cancel";
  cancel.onclick = () => {
    dialog.close();
  };
  dialog.append(cancel);
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(provider.elements.find((view) => view.declaration.name === dialog.returnValue));
    };
    dialog.showModal();
  });
}

// The board's experiments inside the Animanta editor. The editor's frame may
// not load another page or embed one, so an experiment takes the board's
// place in the same page: its markup and stylesheet go in while the board's
// are set aside, and a button brings the board back. Each experiment starts
// once and is kept, set aside, for the next visit.

interface Screen {
  readonly nodes: readonly Node[];
  readonly sheet: HTMLLinkElement | undefined;
}

interface PageModule {
  readonly body: string;
}

/** The experiments' scripts, run the first time each opens. */
const EXPERIMENTS: Readonly<Record<string, () => Promise<unknown>>> = {
  lighting: () => import("../lighting/lighting"),
  breakable: () => import("../breakable/main"),
  rules: () => import("../rules/main"),
  game: () => import("../game-main"),
};

const screens = new Map<string, Screen>();

let shown = "board";

function sheetOf(name: string): HTMLLinkElement | undefined {
  return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find(
    (link) => link.href.endsWith(`/${name}.css`),
  );
}

function release(path: string): string {
  return new URL(`./${path}`, import.meta.url).href;
}

function setAside(): void {
  const screen = screens.get(shown) ?? {
    nodes: Array.from(document.body.childNodes),
    sheet: sheetOf("index"),
  };
  screens.set(shown, screen);
  for (const node of screen.nodes) {
    node.parentNode?.removeChild(node);
  }
  if (screen.sheet) {
    screen.sheet.disabled = true;
  }
}

function bringBack(name: string, screen: Screen): void {
  document.body.append(...screen.nodes);
  if (screen.sheet) {
    screen.sheet.disabled = false;
  }
  shown = name;
  window.dispatchEvent(new Event("resize"));
}

function showBoard(): void {
  const board = screens.get("board");
  if (board && shown !== "board") {
    setAside();
    bringBack("board", board);
  }
}

// A link on an experiment would load another page into the frame, which
// closes the editor: one back to the Playground brings the board back, and
// the others stay put.
document.addEventListener(
  "click",
  (event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (shown === "board" || !(link instanceof HTMLAnchorElement)) {
      return;
    }
    event.preventDefault();
    if (["./", "./index.html"].includes(link.getAttribute("href") ?? "")) {
      showBoard();
    }
  },
  true,
);

function backButton(): HTMLButtonElement {
  const back = document.createElement("button");
  back.type = "button";
  back.className = "back-to-board";
  back.textContent = "Back to the board";
  back.addEventListener("click", showBoard);
  return back;
}

async function start(name: string, mode: string): Promise<void> {
  const sheet = document.createElement("link");
  sheet.rel = "stylesheet";
  sheet.href = release(`${name}.css`);
  document.head.append(sheet);
  const page = (await import(release(`${name}-page.js`))) as PageModule;
  const holder = document.createElement("template");
  holder.innerHTML = page.body;
  document.body.append(holder.content, backButton());
  screens.set(name, { nodes: Array.from(document.body.childNodes), sheet });
  shown = name;
  if (mode) {
    const url = new URL(location.href);
    url.searchParams.set("mode", mode);
    history.replaceState(null, "", url);
  }
  await EXPERIMENTS[name]?.();
}

/** Shows the experiment `name` in place of the board. */
export async function openPage(name: string, mode: string): Promise<void> {
  if (name === shown) {
    return;
  }
  setAside();
  const screen = screens.get(name);
  if (screen) {
    bringBack(name, screen);
    return;
  }
  await start(name, mode);
}

/** Sets the board aside for good, keeping the page's stylesheet, so another view can fill the page. */
export function leaveBoard(): void {
  if (shown !== "board") {
    return;
  }
  setAside();
  const board = screens.get("board");
  if (board?.sheet) {
    board.sheet.disabled = false;
  }
  shown = "left";
}

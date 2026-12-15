// The page of the Animanta editor release: the Playground's own page, with
// its stylesheet moved to a file and its script swapped for the editor's,
// because the editor's frame runs no inline styles or scripts. Links that
// leave the board for other Playground pages are hidden: the release has
// only this page.

const PLAYGROUND_PAGE = new URL("../src/index.html", import.meta.url);

const SCRIPT_TAG = '<script type="module" src="./main.ts"></script>';

/**
 * Hides what leads to Playground pages the release does not have, and lays
 * out a 3D World: the room fills the frame, with its buttons and status over it.
 */
const RELEASE_RULES = [
  ".playground-links,#to3d{display:none!important}",
  ".room-view{position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none}",
  ".room-bar{position:fixed;top:12px;left:12px;display:flex;gap:8px}",
  ".room-bar button{font:14px system-ui;padding:6px 12px;border-radius:8px;border:1px solid #8884;background:#fffd;color:#111}",
  ".room-status{position:fixed;left:12px;bottom:12px;margin:0;max-width:min(560px,90vw);font:14px system-ui;color:#fff;text-shadow:0 1px 2px #000}",
].join("\n");

export interface ShellPage {
  readonly html: string;
  readonly css: string;
}

export async function shellPage(options: {
  readonly origin: string;
  readonly version: string;
  readonly script: string;
  readonly stylesheet: string;
}): Promise<ShellPage> {
  const page = await Bun.file(PLAYGROUND_PAGE).text();
  const style = /<style>([\s\S]*?)<\/style>/u.exec(page);
  if (!style?.[1] || !page.includes(SCRIPT_TAG)) {
    throw new Error("The Playground page has no stylesheet or script to move");
  }
  const head = [
    `<meta name="shell-origin" content="${options.origin}">`,
    `<meta name="editor-version" content="${options.version}">`,
    `<link rel="stylesheet" href="${options.stylesheet}">`,
  ].join("");
  const html = page
    .replace(style[0], head)
    .replace(SCRIPT_TAG, `<script type="module" src="${options.script}"></script>`)
    .replace("<title>CanvasIR Playground</title>", "<title>Canvas IR World</title>");
  if (/<style|style="|<script>/u.test(html)) {
    throw new Error("The editor page still has inline styles or scripts");
  }
  return { html, css: `${style[1].trim()}\n${RELEASE_RULES}\n` };
}

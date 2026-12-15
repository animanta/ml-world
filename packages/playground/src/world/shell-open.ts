// Opens the World editor inside Shell: connects to the document, replays
// what arrived while connecting, and furnishes a World as Animanta creates it.
import type { ServerEvent } from "ml-collab-codec";
import { ShellWorldAuthoring } from "./shell-authoring";
import type { WorldConnection } from "./shell-authoring";
import { ShellWorldEditor } from "./shell-editor";

type ConnectWorld = (options: {
  parentOrigin: string;
  onEvents: (events: unknown) => void;
}) => Promise<WorldConnection>;

export async function openShellWorld(connect: ConnectWorld): Promise<void> {
  const parentOrigin = document.querySelector<HTMLMetaElement>(
    'meta[name="shell-origin"]',
  )?.content;
  if (!parentOrigin) {
    throw new Error("Missing Shell origin");
  }
  const pending: ServerEvent[][] = [];
  let deliver = (events: ServerEvent[]) => {
    pending.push(events);
  };
  const connection = await connect({
    parentOrigin,
    onEvents: (events) => {
      if (Array.isArray(events)) {
        deliver(events as ServerEvent[]);
      }
    },
  });
  const editor = new ShellWorldEditor(new ShellWorldAuthoring(connection));
  for (const events of pending) {
    editor.receive(events);
  }
  editor.furnishIfNew();
  deliver = (events) => {
    editor.receive(events);
  };
}

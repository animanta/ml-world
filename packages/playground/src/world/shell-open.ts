// Opens a World inside Shell: connects to the document and replays what
// arrived while connecting. A 3D World opens in the room view; any other
// World, including a new one, opens as the Playground board, which then
// saves into the document.
import type { ServerEvent } from "ml-collab-codec";
import { ShellWorldAuthoring } from "./shell-authoring";
import type { WorldConnection } from "./shell-authoring";
import { serveReleaseData } from "./release-data";
import { handOff } from "./shell-handoff";
import type { Receive } from "./shell-handoff";

type ConnectWorld = (options: {
  parentOrigin: string;
  onEvents: (events: unknown) => void;
}) => Promise<WorldConnection>;

/** Connects to the document Shell opened this editor on, replaying what arrives meanwhile. */
async function connectWorld(
  connect: ConnectWorld,
): Promise<{ authoring: ShellWorldAuthoring; deliverTo: (receive: Receive) => void }> {
  const parentOrigin = document.querySelector<HTMLMetaElement>(
    'meta[name="shell-origin"]',
  )?.content;
  if (!parentOrigin) {
    throw new Error("Missing Shell origin");
  }
  const pending: ServerEvent[][] = [];
  let deliver: Receive = (events) => {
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
  const authoring = new ShellWorldAuthoring(connection);
  for (const events of pending) {
    authoring.receive(events);
  }
  const deliverTo = (receive: Receive) => {
    deliver = receive;
  };
  deliverTo((events) => {
    authoring.receive(events);
  });
  return { authoring, deliverTo };
}

export async function openShellWorld(connect: ConnectWorld): Promise<void> {
  const { authoring, deliverTo } = await connectWorld(connect);
  serveReleaseData();
  handOff({ authoring, deliverTo });
  // The rest of the editor, `app.js`, beside this script (shell-app.ts).
  await import(new URL("./app.js", import.meta.url).href);
}

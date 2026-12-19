// Opens a World inside Shell: connects to the document and replays what
// arrived while connecting. A 3D World opens in the room view; any other
// World, including a new one, opens as the Playground board, which then
// saves into the document.
import type { WorldSdk } from "./shell-sdk";
import type { ServerEvent } from "ml-collab-codec";
import { ShellWorldAuthoring } from "./shell-authoring";
import type { WorldConnection } from "./shell-authoring";
import { serveReleaseData } from "./release-data";
import { handOff } from "./shell-handoff";
import type { MountWorld } from "./shell-mounts";
import type { Receive } from "./shell-handoff";

type ConnectWorld = (options: {
  parentOrigin: string;
  onEvents: (events: unknown) => void;
}) => Promise<WorldConnection>;

/** Connects to the document Shell opened this editor on, replaying what arrives meanwhile. */
async function connectWorld(
  connect: ConnectWorld,
  parentOrigin: string,
): Promise<{
  connection: WorldConnection;
  authoring: ShellWorldAuthoring;
  deliverTo: (receive: Receive) => void;
  parentOrigin: string;
}> {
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
  return { connection, authoring, deliverTo, parentOrigin };
}

/** Opens the World; `mount`, when Shell offers it, opens other documents live (boards in a room). */
export async function openShellWorld(
  connect: ConnectWorld,
  mount: MountWorld,
  sdk: WorldSdk,
): Promise<void> {
  const parentOrigin = document.querySelector<HTMLMetaElement>(
    'meta[name="shell-origin"]',
  )?.content;
  if (!parentOrigin) {
    throw new Error("Missing Shell origin");
  }
  const opening = sdk.connectDocumentOpening(parentOrigin);

  try {
    const opened = await connectWorld(connect, parentOrigin);
    serveReleaseData();
    handOff({ ...opened, mount, sdk, opening });
    // The rest of the editor, `app.js`, beside this script (shell-app.ts).
    await import(new URL("./app.js", import.meta.url).href);
  } catch (error) {
    opening.close();
    throw error;
  }
}

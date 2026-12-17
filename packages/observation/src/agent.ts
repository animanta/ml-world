import { sceneObservationCapabilities } from "./index";
import type { Observation, ObservationState } from "./index";

interface Scope<Request, Position> {
  readonly inputs: readonly string[];
  readonly context: () => Omit<ObservationState, "occurrenceId"> | null;
  readonly capture: (request: Request) => Promise<Observation>;
  readonly edit?: {
    readonly documentId: string;
    readonly move: (id: string, position: Position) => void;
  };
}

/** One host grant. Only a pick from the last completed inspection can authorize a move. */
export function observationAgent<Request, Position = never>(scope: Scope<Request, Position>) {
  const { edit, context } = scope;
  let last: Extract<Observation, { status: "ready" }> | undefined;
  async function inspect(request: Request): Promise<Observation> {
    last = undefined;
    if (!context()) {
      return { status: "pending", reason: "Scene state is unavailable" };
    }
    const result = await scope.capture(request);
    last = result.status === "ready" ? structuredClone(result) : undefined;
    return result;
  }

  function move(token: string, id: string, position: Position) {
    if (!edit) {
      return "unsupported";
    }
    const current = context();
    if (!last || last.stateToken !== token || !current || !matches(last.state, current)) {
      return "stale";
    }
    if (!picked(last, edit.documentId, id)) {
      return "forbidden";
    }
    last = undefined;
    edit.move(id, position);
    return "applied";
  }

  return {
    capabilities: capabilities(scope),
    context,
    inspect,
    move,
    trial: (): Observation => ({ status: "unsupported", capability: "isolated-probe" }),
  };
}

function matches(state: ObservationState, current: Omit<ObservationState, "occurrenceId">) {
  return (
    state.instanceId === current.instanceId &&
    state.revision === current.revision &&
    state.coordinateSpace === current.coordinateSpace &&
    JSON.stringify(state.clocks) === JSON.stringify(current.clocks)
  );
}

function picked(result: Extract<Observation, { status: "ready" }>, documentId: string, id: string) {
  return result.answers.some(
    ({ kind, object }) =>
      kind === "pick" &&
      object?.source.kind === "authored" &&
      object.source.documentId === documentId &&
      object.source.objectId === id,
  );
}

function capabilities<Request, Position>({ inputs, edit }: Scope<Request, Position>) {
  return {
    ...sceneObservationCapabilities,
    inspect: inputs,
    move: edit ? ["stateToken", "picked authored ID", "position"] : false,
    audio: false,
    media: false,
  };
}

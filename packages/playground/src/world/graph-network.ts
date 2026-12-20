import type { Connector, End } from "@canvas-ir/toolkit";
import { connectable, route } from "@canvas-ir/toolkit";
import { componentStatus, projectWorld } from "@canvas-ir/world-document";
import type { WorldEntity, WorldSnapshot } from "@canvas-ir/world-document";
import type { IRDocument, Rect } from "canvas-ir";
import type { Table } from "ml-collab-codec";
import { BOARD_COMPONENTS } from "./board-components";
import { readTyped } from "./board-typed";
import { connectorOf } from "./board-links";
import { BOARD_PROFILE } from "./board-state";

// Keep the graph to the right of the Playground controls.
export const center = { x: 520, y: 340 };

export function isGraph(world: WorldSnapshot) {
  return (
    world.space === "2d" &&
    world.profile === BOARD_PROFILE &&
    world.parameters?.forceGraph === true &&
    world.y === "down"
  );
}

interface Item {
  id: string;
  drawing: IRDocument;
  box: Rect;
}

export interface Network {
  nodes: Map<string, Item>;
  links: Connector[];
}

function add(network: Network, entity: WorldEntity, drawing: IRDocument) {
  if (entity.kind === "link") {
    const link = connectorOf(drawing);
    if (link?.to) {
      network.links.push(link);
    }
    return;
  }
  const root = drawing.groups?.find((group) => !group.parent);
  if (entity.kind !== "drawing" || !entity.extent || !root) {
    return;
  }
  const { x, y } = entity.position;
  const half = entity.extent;
  const box = { x: x - half.x, y: y - half.y, width: 2 * half.x, height: 2 * half.y };
  network.nodes.set("board:" + root.id, { id: entity.id, drawing, box });
}

function sourceDrawing(world: WorldSnapshot, entity: WorldEntity) {
  return world.drawings.get(entity.drawingId ?? "")?.document;
}

function read(world: WorldSnapshot) {
  const statuses = componentStatus(world, BOARD_COMPONENTS);
  const network: Network = { nodes: new Map(), links: [] };
  for (const entity of world.entities.values()) {
    const status = statuses.get(entity.id);
    const drawing = sourceDrawing(world, entity);
    if (!drawing || status?.state !== "supported") {
      continue;
    }
    const item = readTyped(entity, status.pin.name, drawing);
    if (typeof item !== "string" && item.drawing) {
      add(network, entity, item.drawing);
    }
  }
  return network;
}

export function graph(table: Table) {
  const result = projectWorld(table);
  return result.ok && isGraph(result.value) ? read(result.value) : undefined;
}

export function ends(nodes: Network["nodes"], link: Connector) {
  const box = (key: string) => nodes.get(key)?.box ?? null;
  const resolve = (end: End) => {
    const node = end.key ? nodes.get(end.key) : undefined;
    const data = connectable(node?.drawing.groups?.[0]?.meta?.interfaces, end.attachment);
    return node && data ? { box: node.box, data } : undefined;
  };
  return route(link, box, resolve);
}

import { CONNECTABLE, connectable, drawArrow, toMeta } from "@canvas-ir/toolkit";
import type { Connector } from "@canvas-ir/toolkit";
import { moveEntity } from "@canvas-ir/world-document";
import { center, graph, ends } from "./graph-network";
import type { Network } from "./graph-network";
import { RecordingContext, Scene } from "canvas-ir";
import { measureBoard } from "./board-frames";
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY } from "d3-force";
import type { ChangeBuilder } from "ml-collab-codec";
import { emptyLayout } from "./board-state";

const colors = ["#2563eb", "#0d9488", "#d97706", "#7c3aed", "#db2777", "#0284c7"];

interface Vertex {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
}

interface Edge {
  source: Vertex;
  target: Vertex;
}

function settle(nodes: Vertex[], edges: Edge[]) {
  const simulation = forceSimulation(nodes)
    .stop()
    .force(
      "links",
      forceLink<Vertex, Edge>(edges).distance((link) =>
        link.source.color === link.target.color ? 72 : 160,
      ),
    )
    .force("charge", forceManyBody().strength(-530))
    .force(
      "collide",
      forceCollide<Vertex>((node) => node.radius + 9),
    )
    .force("x", forceX(center.x).strength(0.055))
    .force("y", forceY(center.y).strength(0.1));
  simulation.tick(220);
}

function network() {
  const nodes: Vertex[] = [];
  const edges: Edge[] = [];
  const hubs = colors.map((color, index) => {
    const angle = (index * Math.PI) / 3;
    const x = center.x + 230 * Math.cos(angle);
    const y = center.y + 165 * Math.sin(angle);
    const hub = { id: `hub-${String(index)}`, color, x, y, radius: 20 };
    nodes.push(hub);
    for (let i = 0; i < 4; i++) {
      const leaf = {
        id: `node-${String(index)}-${String(i)}`,
        color,
        x: x + 60 * Math.cos((i * Math.PI) / 2),
        y: y + 60 * Math.sin((i * Math.PI) / 2),
        radius: 12,
      };
      nodes.push(leaf);
      edges.push({ source: hub, target: leaf });
    }
    return hub;
  });
  hubs.forEach((source, index) => {
    const target = hubs[(index + 1) % hubs.length];
    if (target) {
      edges.push({ source, target });
    }
  });
  settle(nodes, edges);
  return { nodes, edges };
}

function circle(node: Vertex) {
  const ctx = new RecordingContext();
  const data = { outline: "ellipse", ports: {}, onDelete: "detach" };
  ctx.beginGroup({
    id: node.id,
    meta: { source: "drawn", interfaces: [{ ...CONNECTABLE, data }] },
  });
  ctx.fillStyle = node.color;
  ctx.beginPath();
  ctx.arc(node.x, node.y, node.radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.endGroup();
  return ctx.getDocument();
}

function end({ x, y, id }: Vertex) {
  return { key: "board:" + id, x, y, attachment: CONNECTABLE };
}

function line(nodes: Network["nodes"], { source, target }: Edge, index: number) {
  const ctx = new RecordingContext();
  const connector: Connector = {
    kind: "arrow",
    from: end(source),
    to: end(target),
    color: "#94a3b8",
    seed: index + 1,
    bend: 0,
    style: { look: "clean", head: "none", path: "straight", width: 2, gap: 2 },
  };
  const path = ends(nodes, connector);
  const kept = {
    ...connector,
    from: { ...connector.from, ...path.from },
    to: { ...connector.to, ...path.to },
  };
  ctx.beginGroup({
    id: `edge-${String(index)}`,
    meta: { source: "drawn", connector: toMeta(kept) },
  });
  drawArrow(ctx, path, connector);
  ctx.endGroup();
  return ctx.getDocument();
}

export function graphLayout() {
  const layout = emptyLayout();
  layout.inventory = true;
  layout.forceGraph = true;
  const { nodes, edges } = network();
  const items: Network["nodes"] = new Map();
  for (const node of nodes) {
    const drawing = circle(node);
    const box = new Scene(drawing).bounds(node.id);
    if (box) {
      items.set("board:" + node.id, { id: node.id, drawing, box });
    }
  }
  layout.drawings = [
    ...edges.map((edge, index) => line(items, edge, index)),
    ...[...items.values()].map((item) => item.drawing),
  ];
  const bounds = new Map(
    layout.drawings.map((drawing) => {
      const id = drawing.groups?.[0]?.id ?? "";
      return ["board:" + id, new Scene(drawing).bounds(id)];
    }),
  );
  measureBoard(
    layout,
    (key) => bounds.get(key) ?? null,
    () => null,
  );
  return layout;
}

function nodeColor(drawing: ReturnType<typeof circle>) {
  const op = drawing.ops[0];
  return op?.kind === "fill" && typeof op.paint === "string" ? op.paint : "";
}

function vertices(network: Network) {
  const nodes = new Map<string, Vertex>();
  for (const [key, { id, box, drawing }] of network.nodes) {
    if (!connectable(drawing.groups?.[0]?.meta?.interfaces)) {
      continue;
    }
    const color = nodeColor(drawing);
    nodes.set(key, {
      id,
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      radius: Math.max(box.width, box.height) / 2,
      color,
    });
  }
  return nodes;
}

/** Each run reads current connections and commits only final node positions. */
export function arrangeGraph(builder: ChangeBuilder) {
  const network = graph(builder.current());
  if (!network) {
    throw new Error("Graph unavailable");
  }
  const nodes = vertices(network);
  const edges = connections(nodes, network);
  settle([...nodes.values()], edges);
  for (const node of nodes.values()) {
    moveEntity(builder, node.id, { x: node.x, y: node.y });
  }
}

function connections(nodes: Map<string, Vertex>, network: Network) {
  const edges: Edge[] = [];
  for (const link of network.links) {
    const source = nodes.get(link.from.key ?? "");
    const target = nodes.get(link.to?.key ?? "");
    if (source && target) {
      edges.push({ source, target });
    }
  }
  return edges;
}

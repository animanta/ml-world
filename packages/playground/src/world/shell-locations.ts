import { boardIcon } from "./shell-icons";
import { accessibilityTree } from "canvas-ir";
import type { AccessibleNode } from "canvas-ir";
import type { Board } from "@canvas-ir/toolkit";
import type { WorldSnapshot } from "@canvas-ir/world-document";
import type { Destination } from "./shell-navigation";
import { tools } from "./shell-tools";

function places(tree: readonly AccessibleNode[], parent?: string): Destination[] {
  return tree.flatMap((node) => [
    {
      key: node.id,
      icon: boardIcon(node.role),
      label: node.label || node.id,
      ...(parent ? { parent } : {}),
    },
    ...places(node.children, node.id),
  ]);
}

function boardEntries(board: Board, tree: readonly AccessibleNode[]) {
  const entries = places(tree);
  const { groups, ops } = board.scene.document;
  for (const group of groups ?? []) {
    if (!group.parent) {
      entries.push({ key: group.id, label: group.id, icon: "group" });
    }
  }
  for (const item of ops) {
    if (item.kind === "text" && item.text.trim()) {
      entries.push({ key: item.id, label: item.text, textOnly: true });
    }
  }
  return entries;
}

export function boardLocations(board: Board) {
  const { canvas } = board.options;
  const tilted = () => document.body.classList.contains("board-in-3d");
  const navigation = tools.attach({
    canvas: () => (tilted() ? document.querySelector<HTMLCanvasElement>(".board-3d") : canvas),
  });
  navigation.jump = (key) => {
    if (!canvas.isConnected || tilted() || board.dragActive || board.tools.drawing) {
      return false;
    }
    const bounds = board.boxOf(key);
    if (!bounds) {
      return false;
    }
    board.select([key]);
    board.reveal(bounds);
    return true;
  };
  const update = (tree: readonly AccessibleNode[]) => {
    navigation.update(boardEntries(board, tree));
  };
  update(accessibilityTree(board.scene));
  const mirror = board.on("mirror", update);
  const selected = board.on("selected", (ids) => {
    navigation.activate(ids[0]);
  });
  return () => {
    mirror();
    selected();
  };
}

export function roomLocations(world: WorldSnapshot): Destination[] {
  const entries: Destination[] = [];
  for (const key of world.views.keys()) {
    entries.push({ key, icon: "view", label: "View · " + key });
  }
  for (const key of world.cameras.keys()) {
    entries.push({ key, icon: "camera", label: "Camera · " + key });
  }
  for (const { id, kind, parentId, documentId } of world.entities.values()) {
    if (kind === "body") {
      continue;
    }
    const icon = kind === "light" ? "light" : "mesh";
    entries.push({
      key: id,
      icon: documentId ? "mount" : icon,
      label: kind + " · " + id,
      ...(parentId ? { parent: parentId } : {}),
    });
  }
  return entries;
}

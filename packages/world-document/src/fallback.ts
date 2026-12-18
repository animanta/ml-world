// What a reader shows for an entity whose package it lacks: the picture or
// model the package stored, or a labelled box of the entity's size.
import type { WorldEntity, WorldPosition, WorldSnapshot } from "./model";

export type Placeholder =
  /** A stored image or model, resolved like any World resource. */
  | { readonly type: "resource"; readonly resourceId: string; readonly extent?: WorldPosition }
  /** The entity's own native drawing. */
  | { readonly type: "drawing"; readonly drawingId: string; readonly extent?: WorldPosition }
  /** A box of the entity's size, labelled with its kind. */
  | { readonly type: "box"; readonly extent: WorldPosition; readonly label: string };

/**
 * The placeholder for an entity whose package the reader lacks, or undefined
 * when the entity stores neither a fallback nor a size.
 */
export function placeholderOf(world: WorldSnapshot, entity: WorldEntity): Placeholder | undefined {
  const { fallbackId, extent } = entity;
  const sized = extent === undefined ? {} : { extent };
  if (fallbackId !== undefined && world.resourceEntries.has(fallbackId)) {
    return { type: "resource", resourceId: fallbackId, ...sized };
  }
  if (fallbackId !== undefined && world.drawings.has(fallbackId)) {
    return { type: "drawing", drawingId: fallbackId, ...sized };
  }
  return extent === undefined ? undefined : { type: "box", extent, label: entity.kind };
}

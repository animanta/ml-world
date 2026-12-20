import {
  applyChanges,
  createAllocator,
  decodeDocumentJson,
  DiagnosticError,
  fromTable,
  ROOT_ID,
  parseDocument,
  serializeDocument,
  toTable,
  validateDocument,
} from "ml-collab-codec";
import type { Change, ChangeBuilder, DocumentModel, Result, Table } from "ml-collab-codec";
import { projectValidatedTable } from "./projection";
import type { WorldPosition, WorldSnapshot } from "./projection";
import {
  materialWorldSchema,
  worldSchema,
  worldSchemaV1,
  worldSchemaV2,
  worldSchemaV3,
  worldSchemaV4,
  worldSchemaV6,
} from "./schema";

export { worldSchema, worldSchemaV1, worldSchemaV2, worldSchemaV3, worldSchemaV4, worldSchemaV6 };

export {
  materialWorldDefinition,
  worldSchemaV6Definition,
  worldSchemaDefinition,
  worldSchemaV3Definition,
  worldSchemaV4Definition,
} from "./schema";

export {
  matchesPin,
  checkComponentWrites,
  componentStatus,
  parameterProblems,
  pinComponent,
  readsVersion,
} from "./components";

export type {
  ActionDeclaration,
  ActionRole,
  ComponentDeclaration,
  ComponentStatus,
  EventDeclaration,
} from "./components";

export { ComponentCatalog, mayRun, runAction, undeclaredWrites } from "./actions";

export type { ActionCall, ActionHandler, ActionRequest, ComponentImplementation } from "./actions";

export {
  drawingJson,
  insertDrawing,
  insertDrawingGroup,
  insertDrawingOp,
  removeDrawingNode,
  setDrawingGroup,
  setDrawingOp,
} from "./drawing";

export type {
  WorldCamera,
  WorldComponent,
  WorldDocumentRef,
  WorldDrawing,
  WorldEntity,
  WorldOpaque,
  WorldPosition,
  WorldResource,
  WorldRotation,
  WorldSnapshot,
  WorldView,
} from "./projection";

function open(parsed: Result<DocumentModel>): Result<Table> {
  if (!parsed.ok) {
    return parsed;
  }
  const table = toTable(parsed.value, createAllocator());
  const projected = projectValidatedTable(table);
  return projected.ok ? { ok: true, value: table, diagnostics: [] } : projected;
}

/** Each version is a subset of the next, so upgrading only restamps the root. */
function upgrade(parsed: Result<DocumentModel>): Result<DocumentModel> {
  if (!parsed.ok) {
    return parsed;
  }
  const { root } = parsed.value;
  return {
    ...parsed,
    value: {
      schemaId: worldSchema.id,
      schemaVersion: worldSchema.version,
      root: { ...root, props: { ...root.props, version: worldSchema.version } },
    },
  };
}

const OLDER = [worldSchemaV1, worldSchemaV2, worldSchemaV3, worldSchemaV4];

const schemas = [...OLDER, worldSchema, materialWorldSchema, worldSchemaV6];

function schemaFor(version: unknown) {
  return schemas.find((schema) => schema.version === version) ?? worldSchema;
}

/** Open tagged source. Versions 1–4 upgrade to the default file schema. */
export function openWorldSource(source: string): Result<Table> {
  const schema = schemaFor(/^\s*<world\b[^>]*\sversion="([\d.]+)"/.exec(source)?.[1]);
  const parsed = parseDocument(source, schema);
  return open(OLDER.includes(schema) ? upgrade(parsed) : parsed);
}

/** Open JSON without rewriting opt-in file versions. */
export function openWorldJson(json: unknown): Result<Table> {
  const schema = schemaFor((json as { schemaVersion?: unknown } | null)?.schemaVersion);
  const parsed = decodeDocumentJson(json, schema);
  return open(OLDER.includes(schema) ? upgrade(parsed) : parsed);
}

// Live Shell replicas stay on their registered schema. Unlike a file import,
// projecting or serializing them must not silently change their version.
function tableSchema(table: Table) {
  const version = table.get(ROOT_ID)?.props.version;
  return schemaFor(version);
}

export function worldToJson(table: Table): DocumentModel {
  const schema = tableSchema(table);
  return fromTable(table, schema.id, schema.version);
}

export function worldToSource(table: Table): string {
  return serializeDocument(worldToJson(table), tableSchema(table));
}

export function projectWorld(table: Table): Result<WorldSnapshot> {
  try {
    const diagnostics = validateDocument(worldToJson(table).root, tableSchema(table));
    return diagnostics.length ? { ok: false, diagnostics } : projectValidatedTable(table);
  } catch (error) {
    if (error instanceof DiagnosticError) {
      return { ok: false, diagnostics: error.diagnostics };
    }
    throw error;
  }
}

/** Codec authority validator for world references and placement, used alongside the schema. */
export function validateWorldCandidate(candidate: Table): string | null {
  const result = projectWorld(candidate);
  return result.ok ? null : new DiagnosticError(result.diagnostics).message;
}

/** Applies a local transaction or its inverse and validates the entire candidate. */
export function applyWorldChanges(table: Table, changes: readonly Change[]): Table {
  const candidate = applyChanges(table, changes);
  const result = projectWorld(candidate);
  if (!result.ok) {
    throw new DiagnosticError(result.diagnostics);
  }
  return candidate;
}

/** Set a movable entity's position in its authored coordinate space. */
export function moveEntity(
  builder: ChangeBuilder,
  entityId: string,
  position: WorldPosition,
): void {
  requireTag(builder, entityId, "entity");
  setPosition(builder, entityId, position);
}

/** Set a virtual camera's position in its authored coordinate space. */
export function moveCamera(
  builder: ChangeBuilder,
  cameraId: string,
  position: WorldPosition,
): void {
  requireTag(builder, cameraId, "camera");
  setPosition(builder, cameraId, position);
}

function setPosition(builder: ChangeBuilder, id: string, position: WorldPosition): void {
  const { x, y, z } = position;
  builder.set(id, "position", { x, y, ...(z === undefined ? {} : { z }) });
}

/** Change one occurrence's camera, or clear its override to use the world default. */
export function setViewCamera(builder: ChangeBuilder, viewId: string, cameraId?: string): void {
  requireTag(builder, viewId, "view");
  if (cameraId !== undefined) {
    requireTag(builder, cameraId, "camera");
  }
  builder.set(viewId, "camera", cameraId);
}

function requireTag(builder: ChangeBuilder, id: string, tag: string): void {
  if (builder.read(id)?.tag !== tag) {
    throw new DiagnosticError([
      { code: "danglingReference", path: id, message: `Expected a ${tag} with id "${id}"` },
    ]);
  }
}

export { digestOf, ResourceLoader, resolveDocument } from "./resources";

export {
  insertEntity,
  removeEntity,
  setEntityFallback,
  setEntityParameters,
  sizeEntity,
  turnEntity,
} from "./entity-edits";

export type { NewEntity } from "./entity-edits";

export type {
  DocumentReadiness,
  DocumentSource,
  OpenedDocument,
  ResourceFetch,
  ResourceReadiness,
} from "./resources";

export {
  insideSpace,
  mountsOf,
  moveItem,
  placedNodes,
  placeItem,
  PLACEMENT_KIND,
  releaseItem,
  STILL,
} from "./mounts";

export type {
  EditOutcome,
  ElementEdit,
  ElementFrame,
  ElementMode,
  ElementAnchor,
  ElementNode,
  ElementModel,
  ElementPackage,
  ElementPicture,
  ElementTime,
  ItemFrame,
  ItemPlacement,
  LiveChange,
  LiveDocument,
  MountContext,
  Mount,
  MountedElement,
} from "./mounts";

export { itemView, mountPicture, turnOf } from "./mount-drawing";

export { mountClip, snapshotDocument } from "./mount-clip";

export { Playback, renderFrames } from "./playback";

export type { FrameRange } from "./playback";

export { loadElementPackage, manifestOf, readElementManifest, sha256Of } from "./element-packages";

export type {
  ElementManifest,
  LoadResult,
  ManifestResult,
  PackageAccess,
} from "./element-packages";

export { checkProvider } from "./world-provider";

export type { WorldProvider } from "./world-provider";

export { resolvePinnedPackages } from "./pinned-packages";

export { ElementRegistry } from "./elements";

export type { LiveDocumentSource, MountHost, MountResult } from "./elements";

export { placeholderOf } from "./fallback";

export type { PackagePin } from "./model";

export type { Placeholder } from "./fallback";

export { rotate } from "./rotation";

export type { WorldLayout, WorldMeasure } from "./model";

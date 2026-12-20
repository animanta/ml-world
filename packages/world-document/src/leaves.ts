import { ROOT_ID } from "ml-collab-codec";
import type { TableNode } from "ml-collab-codec";
import { reference, requiredReference } from "./model";
import type {
  PackagePin,
  WorldComponent,
  WorldDocumentRef,
  WorldOpaque,
  WorldResource,
  WorldSnapshot,
} from "./model";

export function componentOf(row: TableNode): WorldComponent {
  const implementation = reference(row, "implementation");
  return {
    id: row.id,
    name: requiredReference(row, "name"),
    ...(row.props.package ? { package: row.props.package as unknown as PackagePin } : {}),
    declaration: requiredReference(row, "declaration"),
    ...(implementation === undefined ? {} : { implementation }),
  };
}

export function documentOf(row: TableNode): WorldDocumentRef {
  const formatVersion = reference(row, "formatVersion");
  const revision = row.props.revision;
  return {
    id: row.id,
    format: requiredReference(row, "format"),
    target: requiredReference(row, "target"),
    ...(formatVersion === undefined ? {} : { formatVersion }),
    ...(typeof revision === "number" ? { revision } : {}),
  };
}

export function opaqueRow(row: TableNode, parent: TableNode): WorldOpaque {
  return {
    id: row.id,
    tag: row.tag,
    ...(parent.id === ROOT_ID ? {} : { parentId: parent.id }),
  };
}

export function resourceOf(row: TableNode): WorldResource {
  const type = reference(row, "type");
  const digest = reference(row, "digest");
  const revision = reference(row, "revision");
  return {
    id: row.id,
    uri: requiredReference(row, "uri"),
    ...(type === undefined ? {} : { type }),
    ...(digest === undefined ? {} : { digest }),
    ...(revision === undefined ? {} : { revision }),
  };
}

export function rootFields(root: TableNode) {
  const { profile, units, y, parameters } = root.props as Partial<
    Pick<WorldSnapshot, "profile" | "units" | "y" | "parameters">
  >;
  return {
    ...(profile === undefined ? {} : { profile }),
    ...(units === undefined ? {} : { units }),
    ...(y === undefined ? {} : { y }),
    ...(parameters === undefined ? {} : { parameters }),
  };
}

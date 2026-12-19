import { matchesPin } from "@canvas-ir/world-document";
import type { ActionDeclaration, LiveDocument, MountedElement } from "@canvas-ir/world-document";
import type { JsonObject, JsonSchema } from "ml-collab-codec";
import type { ShownMount } from "./mount-layer";
import { providerFor } from "./shell-formats";
import type { ShellDocuments } from "./shell-mounts";

export function authorFields(action: ActionDeclaration) {
  if (action.role !== "author" || action.writes.length) {
    return undefined;
  }
  const { params } = action;
  if (!params) {
    return [];
  }
  if (params.type !== "object" || !params.properties) {
    return undefined;
  }
  return objectFields(params, params.properties);
}

function objectFields(params: JsonSchema, properties: Readonly<Record<string, JsonSchema>>) {
  const keys = ["type", "properties", "required", "additionalProperties", "title", "description"];
  if (
    Object.keys(params).some((key) => !keys.includes(key)) ||
    params.required?.some((key) => !Object.hasOwn(properties, key))
  ) {
    return undefined;
  }
  const fields = Object.entries(properties);
  if (fields.some(([, schema]) => !simple(schema))) {
    return undefined;
  }
  return fields.map(([key, schema]) => ({
    key,
    schema,
    required: params.required?.includes(key) ?? false,
  }));
}

function simple(schema: JsonSchema) {
  const keys = ["title", "description", "type", "minimum", "maximum", "minLength", "maxLength"];
  return (
    ["boolean", "number", "integer", "string"].includes(schema.type ?? "") &&
    Object.keys(schema).every((key) => keys.includes(key))
  );
}

type Fields = NonNullable<ReturnType<typeof authorFields>>;

interface Tool {
  label: string;
  name: string;
  source: LiveDocument;
  element: MountedElement;
  fields: Fields;
}

function title(name: string) {
  const words = name
    .replaceAll("-", " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function offers({ mount, element }: ShownMount, documents: ShellDocuments, index: number): Tool[] {
  if (!element) {
    return [];
  }
  const source = documents.open(mount.ref.target);
  if (typeof source === "string" || !source.writable) {
    return [];
  }
  const provider = providerFor(mount.ref, mount.element);
  const view = provider?.elements.find((item) => matchesPin(mount.element, item.declaration));
  const panel = title(mount.element.name.split(".").at(-1) ?? "");
  return Object.entries(view?.declaration.actions ?? {}).flatMap(([name, action]) => {
    const fields = authorFields(action);
    const label = `${String(index + 1)}. ${panel} · ${title(name)}`;
    return fields ? [{ label, name, source, element, fields }] : [];
  });
}

function numbers(schema: JsonSchema) {
  const input = document.createElement("input");
  input.type = "number";
  input.step = schema.type === "integer" ? "1" : "any";
  if (schema.minimum !== undefined) {
    input.min = String(schema.minimum);
  }
  if (schema.maximum !== undefined) {
    input.max = String(schema.maximum);
  }
  return input;
}

function strings(schema: JsonSchema) {
  const input = document.createElement("input");
  if (schema.minLength !== undefined) {
    input.minLength = schema.minLength;
  }
  if (schema.maxLength !== undefined) {
    input.maxLength = schema.maxLength;
  }
  return input;
}

function suggestions(key: string, source: LiveDocument, input: HTMLInputElement) {
  // Suggest matching rows without making a naming convention mandatory.
  const list = document.createElement("datalist");
  list.id = "rows-" + key;
  input.setAttribute("list", list.id);
  for (const row of source.table().values()) {
    if (row.tag + "Id" === key) {
      const label = typeof row.props.label === "string" ? row.props.label : row.id;
      list.append(new Option(label, row.id));
    }
  }
  return list;
}

function fieldControl(schema: JsonSchema) {
  if (schema.type === "boolean") {
    const select = document.createElement("select");
    select.append(new Option("—", ""), new Option("Yes", "true"), new Option("No", "false"));
    return select;
  }
  return schema.type === "string" ? strings(schema) : numbers(schema);
}

function formFields(tool: Tool, form: HTMLFormElement) {
  const entries = tool.fields.map((field) => {
    const { key, schema, required } = field;
    const label = document.createElement("label");
    const input = fieldControl(schema);
    input.required = required;
    input.name = "param-" + key;
    label.append((schema.title ?? title(key)) + (required ? "" : " (optional)"), input);
    if (input instanceof HTMLInputElement && schema.type === "string" && key.endsWith("Id")) {
      form.append(suggestions(key, tool.source, input));
    }
    form.append(label);
    return { input, key, type: schema.type };
  });
  return (): JsonObject => {
    const result = new Map<string, string | number | boolean>();
    for (const { input, key, type } of entries) {
      if (input.value !== "") {
        result.set(key, parseInput(input.value, type));
      }
    }
    return Object.fromEntries(result);
  };
}

export function parseInput(value: string, type: JsonSchema["type"]) {
  if (type === "string") {
    return value;
  }
  return type === "boolean" ? value === "true" : Number(value);
}

function render(tool: Tool, form: HTMLFormElement) {
  form.replaceChildren();
  const params = formFields(tool, form);
  const apply = document.createElement("button");
  apply.textContent = "Apply to source";
  const status = document.createElement("output");
  form.append(apply, status);
  apply.type = "button";
  apply.onclick = () => {
    if (!form.reportValidity()) {
      return;
    }
    if (!tool.source.writable || !form.closest("dialog")?.open) {
      return;
    }
    try {
      const result = tool.element.edit({ type: "action", name: tool.name, params: params() });
      status.textContent = result.ok ? "Edit sent" : result.reason;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Edit failed";
    }
  };
  return tool.source.subscribe(({ refused }) => {
    if (refused) {
      status.textContent = refused;
    }
  });
}

function showTools(tools: Tool[]) {
  const dialog = document.createElement("dialog");
  dialog.className = "mount-views mount-actions";
  dialog.setAttribute("aria-label", "Document tools");
  const picker = document.createElement("select");
  picker.setAttribute("aria-label", "View and action");
  picker.append(...tools.map((tool) => new Option(tool.label)));
  const form = document.createElement("form");
  let unsubscribe: (() => void) | undefined;
  picker.onchange = () => {
    const tool = tools[picker.selectedIndex];
    if (tool) {
      unsubscribe?.();
      unsubscribe = render(tool, form);
    }
  };
  const close = document.createElement("button");
  close.textContent = "Close";
  close.onclick = () => {
    dialog.close();
  };
  dialog.append(picker, form, close);
  document.body.append(dialog);
  picker.dispatchEvent(new Event("change"));
  dialog.onclose = () => {
    unsubscribe?.();
    dialog.remove();
  };
  dialog.showModal();
  return dialog;
}

export class MountActions {
  readonly button = document.createElement("button");

  private dialog?: HTMLDialogElement;

  private tools: Tool[] = [];

  constructor() {
    this.button.textContent = "Document tools";
    this.button.hidden = true;
    this.button.onclick = () => {
      this.dialog = showTools(this.tools);
    };
  }

  update(shown: ShownMount[], documents: ShellDocuments) {
    const next = shown.flatMap((item, i) => offers(item, documents, i));
    if (
      next.length !== this.tools.length ||
      next.some(
        (tool, i) =>
          tool.element !== this.tools[i]?.element || tool.source !== this.tools[i].source,
      )
    ) {
      this.dialog?.close();
    }
    this.tools = next;
    this.button.hidden = !next.length;
  }

  dispose() {
    this.dialog?.close();
    this.button.remove();
    this.tools = [];
  }
}

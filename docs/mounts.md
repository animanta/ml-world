# Mounting other documents in a World

A World can show another document as a live space inside it: a score with its instruments on a table, a text document on a desk, a board on a wall. This page is the integration contract for any document format that wants to appear in a World. It covers what the World saves, what the format's element implements, and what the host does once for every format.

The first part is in `world-document` (`src/mounts.ts`, tested in `test/mounts.test.ts`). What is still to build is listed at the end and tracked in [#42](https://github.com/animanta/ml-world/issues/42).

## The idea

- **Each format keeps its own document.** A mounted document keeps its own schema, history, permissions and export. The World stores a reference to it, never a copy, and no transaction spans both.
- **The format ships an element.** An element is a code package with a declaration (name, version, parameters, actions, events) that mounts one document of its format and exposes the document's items to the host.
- **The host does the shared work once.** Selecting, dragging, turning, snapping, pan and zoom, cards and panels, playback time, 2D, 3D and AR drawing, and hand input in AR. An element writes only what is specific to its format: how its items look and what an edit means in its document.
- **The same element runs everywhere.** It runs inside a World on a desk, in a room or on an AR table. It runs alone as the format's own editor (the World runtime with one mount filling the view). It also runs inside other documents that mount a World, such as a video timeline, in a non-editing mode.

## What the World saves

A mount is an entity that pins an element and names a document reference:

```html
<component id="pin:stage" name="example.stage" declaration="1.0.0" implementation="1.0.0" />
<document id="song" format="example.score" format-version="1" target="score-1" />
<entity
  id="stage"
  kind="stage"
  component="pin:stage"
  document="song"
  position.x="0"
  position.y="0.9"
  position.z="0"
/>
```

The mount's own frame (position, turn) says where the space stands, and its parameters say how to show it (for example, which view). The contents come from the referenced document. If the element is not installed, the mount opens read-only like any other missing component.

### Items placed by the World

Each item in a mounted space may be moved by the host. Where the move is saved depends on where it lands:

| The item is moved                                                     | Saved in                                               | Example                                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| Inside its space                                                      | The mounted document, by the element                   | A note moved in time; an instrument moved on its stage       |
| Out of its space into the World (only items the element marks `free`) | The World, as a placement of that item                 | An instrument carried from the stage to a corner of the room |
| Back inside its space                                                 | The mounted document; the World's placement is removed | The instrument put back on the stage                         |

A placement is a child entity of the mount with kind `placement` and the item's ID in its parameters:

```html
<entity id="stage~piano" kind="placement">
  <script type="application/json">
    { "position": { "x": 2.5, "y": -0.9, "z": 1 }, "parameters": { "item": "piano" } }
  </script>
</entity>
```

The item still belongs to the mounted document; it is still drawn, played and edited by its element. Only this World's view of where it stands changes, so another World mounting the same document still sees the item in its own space.

Moving content into a different document (a passage of a score onto a text page) is not a move: it is a copy that the receiving element accepts or refuses, like a paste between apps.

## What an element implements

```ts
interface ElementPackage {
  declaration: ComponentDeclaration; // what a World pins
  formats: readonly string[]; // document formats it mounts
  modes: readonly ElementMode[]; // "edit" | "present" | "render"
  mount(context: MountContext): MountedElement;
}

interface MountContext {
  document: LiveDocument; // opened live through the host, under the viewer's grants
  mode: ElementMode;
  parameters: JsonObject; // the mount's parameters
  changed(): void; // the element's items changed: redraw and re-hit them
}

interface MountedElement {
  space(): WorldPosition; // half its size along each axis
  nodes(): readonly ElementNode[]; // items the host may hit, select and drag
  edit(edit: ElementEdit): EditOutcome; // a move or an action, saved in the element's own document
  dispose(): void;
}

interface LiveDocument {
  format: string;
  formatVersion: string;
  writable: boolean;
  table(): Table; // the document as it stands now
  edit(write: (builder: ChangeBuilder) => void): EditOutcome; // one transaction in the mounted document
  subscribe(listener: () => void): () => void; // hear changes from anyone who has it open
}
```

An `ElementNode` has an ID, a frame in the mount's space (position and optional rotation), an `extent` for hit testing and selection, and a `move` rule:

- `free`: the item may also leave the space.
- `within`: it moves only inside the space.
- `fixed`: it does not move.

Exposing items as nodes, rather than as one opaque picture, is what lets the host's gestures work on another format's items in 2D, 3D and AR without the format implementing them.

### Modes

- **edit**: people and agents change the document; host gestures are on.
- **present**: shown and playable, with no editing.
- **render**: drawn into frames by a host that drives time, such as a video timeline. The same time must always draw the same picture.

## What the host does

- `ElementRegistry` holds the installed element packages. `registry.mount(mount, source, {mode, changed})` finds the package that reads the mount's pin, checks the document's format and the mode, opens the document live through the host's `LiveDocumentSource`, and mounts it. Otherwise it reports why the mount stays read-only: `missing` (no such element, or no such document), `incompatible` (no installed version reads the pin), `unsupported` (another format, or a mode the element does not run in), `forbidden` or `unavailable`.
- `mountsOf(world)` finds the mounts and their placements.
- `placedNodes(nodes, placements)` gives the frame the host draws for each item.
- `moveItem(builder, {mount, element}, {node, to})` routes the end of a drag. Inside the space it calls `element.edit` and clears any placement; outside, it saves a placement for `free` items and refuses the others.
- `placeItem(builder, mount, {item, position})` and `releaseItem` write or remove a placement directly, for example when an agent arranges a room.

## The worked example

`@canvas-ir/world-example/mount` holds the first element, `canvas-ir.world-mount`: it mounts another World, such as a board on a table in a room. Its parameters are the space's `width` and `height` (and `depth`) in the mounted World's units, and a `scale` from those units to the room's. Its items are the mounted World's top-level entities, sized by their `width` and `height` parameters when they have them. A drag inside the space moves the entity in the mounted World's own document, and every mount of the same document sees it. `LocalWorlds` is a host's shelf of World documents open live in one page, used by the Playground and the tests (`packages/world-example/test/world-mount.test.ts`).

The Playground page `mounts.html` shows it in 3D: a board mounted on a table and on a wall of the same room. Dragging a card on the table moves it in the board document, and the wall shows the move. Dragging a card off the board places it in the room, while the board keeps it where it was. Both documents are shown as text beside the view. The page is checked by `packages/playground/scripts/check-mounts.ts`. The room view draws mounts with `MountLayer` (`packages/playground/src/world/mount-layer.ts`). An item is drawn on the front of its mount's panel, the side toward −z in Babylon's left-handed view, and an element whose World has y pointing down turns y up for the mount.

## Still to build

1. **Element packages from other repositories.** A published package layout (declaration, code entry, assets, version) and installing one in the Animanta World editor by its pinned version. Until then, elements are bundled into the editor's release.
2. **Live mounted documents in Animanta.** A `LiveDocumentSource` backed by the Animanta host, so a mounted document opens for editing under its own permissions and follows its changes live.
3. **Host gestures on element nodes.** Selection, handles and dragging in the 2D desk, the 3D room view and the AR table, all calling `moveItem`.
4. **Modes in hosts.** Present and render hosts, including a host that mounts a World inside a timeline.

# World documents

`@canvas-ir/world-document` is an optional TypeScript authoring library backed by
ML Collab Codec. A World stores authored scene and component state, resource
references, views and timing as a versioned Codec tree. Applications turn
authored data into engine objects and own resource loading, component behavior
and simulation. The drawing IR in `packages/core` has no dependency on this
package. See the [product design](design.md) for the workflows this format supports.

## Build the isolated Animanta editor

Use the repository's pinned Bun and Codec, with the target Shell checkout
prepared using its frozen dependencies. Run this from the `ml-world` root.

```sh
bun packages/playground/scripts/build-shell-world.ts "$shell_checkout" \
  1.0.0 https://animanta.com /absolute/path/world-1.0.0
```

Build a second version in a separate directory. Supply each `release.json` and its
manifest assets to Shell. The builder imports the shared editor SDK from the supplied
Shell checkout. Use a revision that exports Contents, document search, entry names,
Materials, file downloads, document mounts, `discoverHost`, `isIconPath` and `connectDocumentOpening`.
The build validates all World icon paths against that SDK.

The page preloads `app.js` while `editor.js` connects to Shell. World reports
readiness after the board paints or the 3D scene renders its first ready frame.
On supported hosts the owner’s editor sends a summary and a schematic PNG
after opening and after confirmed revisions settle for 600 ms. Shell can show
that preview on the next authorized open. It uses only shared, top-level
positions and fixed categories. Private regions, mounted documents, external
resources, aliases and unsaved edits stay out of the preview.

The isolated frame cannot fetch external data. Maps, books and Havok WebAssembly
ship as gzipped, Z85-encoded scripts under `data/`, loaded on demand in parts up to
4 MiB each. Shell allows up to 64 MiB across 64 assets. Check the target host before publishing.
Play, Breakable, Rules and the Goldberg machine require `'wasm-unsafe-eval'` in the frame's `script-src`.
If unavailable, Play reports the limitation.

### Board and room

New Worlds and 2D boards open on the Playground desk. Each edit updates changed elements
by ID in the `canvas-ir.board@2` profile, preserving the World ID and unrelated data.
The map, both books, table, series, galaxy, painting and physics sandbox
save whether they are open in the World’s `openDemos` parameter. Opening or closing
one updates other connected desks without moving their cameras.

To give a sample its own history and permissions, create a World and choose
**Sample document** before editing. Each window above starts with
a window and launcher. The [physics sandbox](mounts.md#physics-sandbox) also
saves its pieces and their bodies. **Force graph** starts with editable drawings
and links. **Goldberg machine** opens its own [3D simulation](mounts.md#goldberg-machine).
**Pelican Ride** saves a [playable course](mounts.md#pelican-ride) as a 2D World.
**Motion take** stores the [selected motion and speed](mounts.md#motion-take)
on a character and its motion child.
Open any sample directly from Materials.
On a second desk, use **Add document** to [sort the live table](mounts.md#live-table),
[paint the landscape](mounts.md#paint-by-numbers), [move graph nodes](mounts.md#force-graph)
or [navigate another sample](mounts.md#sample-windows). Converting the remaining
built-in windows to independent documents is part of the
[Playground plan](world-base.md#the-playground-on-this-base).

Centre a demo or mounted document and choose **View in 3D**. The desk tilts
and its windows stand up as tablets. Drag the grip above a mounted document
to carry it. **Look from above** lays the windows back down where they stand.
Writers save the new panel positions on return. The desk keeps each mount’s
original rotation, source reference and access requirements.

The board’s `room` parameter records crate and ball positions and which built-in
windows stand as tablets. Mounted tablets use the existing desk placements.
**Drawings in 3D** opens the three.js room with the live board on its big screen.
Choose **Back to the board** to close it.

**Play Pelican Ride** opens a movable game window on the desk.
Rules, Breakable and Lighting replace the board in the same frame.
**Back to the board** restores it. Rules remembers its initial mode. Shell closes
frames on page navigation and disallows nested frames, so links to separate pages
like Spatial desk, Drawings in 3D and the standalone World editor are omitted.

To build a scene for walking, playing or filming, choose **Blank 3D scene**
before editing a new desk. This removes the placeholder table and opens scene
authoring. Previously saved scenes keep their furniture and camera.

- **Walk** at eye height (1.6 m) with arrows or WASD and drag to look.
  Babylon handles floor and obstacle collisions without WebAssembly. Readers can walk.
  Writers can save **Start here** to aim the default camera at the piece most directly ahead.
- **Play** simulates bodies with Havok. Click to push a piece. **Stop** restores the authored scene.
- **Add document** places another document in the scene. See [mounts](mounts.md).

### Shell tools in the SDK build

Materials identifies World documents with a globe. On hosts that advertise
`contentsIcons`, Contents also distinguishes groups, text, images, controls,
grids, room objects, lights, mounts, views and cameras. Older hosts keep plain labels.

Use **Contents** or **Search** to jump to board items, room objects, mounted boards, views and cameras.
Search also finds drawn text. Return to the flat board or stop Walk or Play before jumping.

Full verification of the following tools on Animanta is still pending.

Open **World** to see the Materials name and rename it where permitted.
Writers can choose **Preview texture** or drop a PNG, JPEG or WebP from Materials
on desktop. Select a room mesh first to see the image on it. **Clear preview**
restores its material. Selection grants temporary access and saves no reference.

**Capture PNG** prepares the current canvas, excluding HTML controls and overlays.
Readers can export too. Choose **Download PNG** and confirm in Shell.
Shell manages access, sharing, history, import and renderer selection.

## Edit a local world in the Playground

Open the [World editor](https://animanta.github.io/ml-world/world/) or [run locally](../README.md#development)
at `/world`. See the [scripted demo](https://animanta.github.io/ml-world/world-demos/document.html)
and [other examples](https://animanta.github.io/ml-world/world-demos/).

1. Choose **Interview template** or **Open .world** for any supported tagged version.
   Select an entity in the preview or by ID. Enter coordinates in World units relative
   to the origin shown in the inspector for nested entities and choose **Apply position**.
2. In **Virtual view**, choose an occurrence and its **Camera**. **World default**
   clears the override if a default exists. **Overview** fits supported geometry
   even without authored views. **Undo** reverts the last position or camera edit.
3. **Save .world** downloads reopenable tagged source. Invalid files show a diagnostic
   and leave the scene intact. Before replacing unsaved edits, **Save and open**
   downloads them, **Discard changes** switches immediately and **Cancel** retains
   edits and undo history.

Pixel Worlds use a fixed orthographic XY frame centered on the target. Native drawings
render from operations. Other entities appear as movable ID markers. Files from
**Save Playground .world** reopen on the [board](playground-world.md).
3D previews use authored camera positions and targets with simple `person`, `table`,
`movable`, `destination` and `obstacle` geometry. The last three support
[World actions](world-runtime.md#tick-indexed-world-actions).

File operations are local. The editor reports and preserves unknown kinds, parameters,
references and undeclared tags without running behaviors or fetching assets.
For collaboration, use [Share live](rooms.md#editing-a-world-together).
Test with `bun run --cwd packages/playground scripts/check-world.ts` after installing Playwright Chromium.

## Run the interview example

After [workspace setup](../README.md#development), run these commands from the repository root.

```sh
bun run packages/world-document/example/interview.ts
bun test packages/world-document
```

The [interview fixture](../packages/world-document/fixtures/interview.world)
defines a table, two people, two cameras, and two shot occurrences that share the
world. Its asset URIs illustrate external references. The example opens the tagged source, saves JSON, reopens it, moves the
table, changes the reverse-shot camera, then undoes both edits.

## Parent layouts in version 6 files

Open the [layout example](../packages/world-document/fixtures/layout.world) in the
[standalone editor](https://animanta.github.io/ml-world/world/). Select a word
or note to inspect its computed center and full size. Move its parent to move the group.
Edit the source to change the layout. The parent places direct child entities in
its local XY plane, starting at its origin and progressing down the page in the
document’s Y convention. Parent transforms still apply.

| Parent `layout.mode` | Layout settings                                                         | Child `measure`                                 |
| -------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `flow`               | Wrap ordered runs at `width`, advancing by the tallest run in each line | `width`, `height` measured by the package       |
| `list`               | Stack in document order                                                 | `width`, `height`                               |
| `grid`               | Fill `columns` cells per row with cell `width` and `height`             | Omit                                            |
| `track`              | `scale` units per time unit, lane `height`                              | `start`, `duration`, optional zero-based `lane` |

All modes allow a nonnegative `gap` between items or lanes. Tracks allow overlaps.
Omit `position`, `relativeTo` and `extent` on managed children. Projection derives
them in memory, so changing a parent leaves child rows untouched. Free placement
remains the default and requires `position`. Cameras keep their own positions.

Use `worldSchemaV6` for these files. Hosted Worlds retain version 5 placement rules pending [hosted layout support](https://github.com/animanta/ml-world/issues/61).

## Schema versions

The default JSON model declares `schemaId: "canvas-ir.world"` and `schemaVersion: "5"`.
The tagged source declares `version="5"` on the root. Versions 1 through 4
open as version 5 on file import. Live replicas keep their registered version.

Version 5 adds an optional `package` to a component. Its `uri` identifies the
manifest and its `digest` is `sha256-` followed by the base64 SHA-256 of the
manifest bytes. The manifest in turn identifies the exact module bytes.
A [host must trust the package](mounts.md) before using it. A pin without
`package` keeps the earlier declaration compatibility rules.

Version 4 adds two entity properties, so a reader without an element's package
still keeps its place and shows something ([#47](https://github.com/animanta/ml-world/issues/47)):

- `extent`: half its size along each axis around its position (`x`, `y`, and
  `z` in 3D), written by its package. `sizeEntity` sets it.
- `fallback`: the ID of a resource (an image or a model) or of the entity's own
  drawing to show when its package is missing. `setEntityFallback` sets it.

`placeholderOf(world, entity)` says what to show: the stored resource or
drawing, or else a box of the entity's extent labelled with its kind.

```html
<resource id="die-picture" uri="die.png" type="image/png" />
<entity
  id="die"
  kind="die"
  position.x="10"
  position.y="20"
  extent.x="16"
  extent.y="16"
  fallback="die-picture"
/>
```

Animanta editor 2.0.0 introduced version 4 and 2.2.0 introduced version 5.
Version 5.1 adds the optional `shellAsset` property on a resource for
[performances](motion.md#stage-a-take-in-a-hosted-room). It holds the exact file ID,
SHA-256, size and media type returned by Shell. This reference grants no access.
Each of these schema changes declares an additive upgrade from the preceding schema. Existing
Worlds keep their schema and editor until their owner chooses **Editor settings
→ Upgrade document**.

Version 3 adds an entity `rotation`: how it is turned in its parent's frame.
In 2D it is an `angle` in radians that turns +x toward +y (clockwise on screen
when y is down); in 3D a quaternion `x`, `y`, `z`, `w` (normalized when used).
A child is placed and turned in its parent's turned frame: `projectWorld`
gives each entity its authored `rotation`, and `worldPosition` and
`worldRotation` in the world. A rotation of the wrong shape for the space is
diagnosed.

```html
<entity id="arm" kind="arm" position.x="10" position.y="0" rotation.angle="1.5708">
  <entity id="hand" kind="hand" position.x="5" position.y="0" />
</entity>
```

Version 2 adds:

- `profile` on the root names the dialect a file targets, such as
  `canvas-ir.board@2` for the Playground board. A consumer reads what it
  supports, keeps the rest and reports it.
- `units` (`m` or `px`) and `y` (`up` or `down`) declare the coordinate
  convention. Without them the conventions below apply.
- `parameters` on the root holds profile settings, such as the board's flags.
- An entity may hold one native `drawing`: its Canvas IR groups and operations,
  one `group` or `op` element each, in drawing order (see below).
- Elements with tags the schema does not declare are kept as they are and
  listed as `opaque` by `projectWorld`.
- A resource may declare its media `type` and a `digest` (`sha256-` and the
  base64 SHA-256 of its content). A `document` element references another
  document by `format`, `format-version`, `target` (its document ID) and an
  optional `revision`; an entity names it in `document` (see
  [references and resources](#references-and-resources)).
- An entity's optional `owner` names the participant whose private region its
  subtree is. A plain authority ignores it. A restricted room shows that
  subtree only to its owner (see
  [private regions](world-runtime.md#private-regions)).

Every element has a stable ID unique within the document. The root ID identifies the authored world, and
views each have their own occurrence IDs.

```html
<world id="interview" version="1" space="3d" default-camera="wide">
  <view id="opening" />
  <view id="close-up" camera="detail" />
  <camera id="wide" target="table" position.x="0" position.y="2" position.z="3" />
  <camera id="detail" target="guest" position.x="1" position.y="1" position.z="2" />
  <entity id="table" kind="table" position.x="0" position.y="0">
    <entity id="guest" kind="person" resource="person-model" position.x="1" position.y="1.2" />
  </entity>
  <resource id="person-model" uri="assets/person.glb" />
</world>
```

- The root chooses `space="2d"` or `space="3d"`. Coordinates are in meters.
  The 2D plane has +X right and +Y up. 3D uses right-handed axes with +X
  right, +Y up, and +Z toward a viewer looking straight at the XY plane.
  A 3D position with no Z starts at local Z = 0. Adapters convert coordinates
  for renderers that use other conventions.
- Entities may contain entities and cameras. Position is a translation relative
  to the enclosing entity, or to the world origin for top-level elements. An
  optional `relative-to` entity ID selects a different origin while leaving the
  containing element intact. Cameras look toward their required target entity.
- A resource declares an external URI. An entity's optional `resource` names
  that declaration by ID. The application resolves URIs. An optional view
  `camera` selects a camera for that occurrence. When omitted, the world must
  supply `default-camera`.
- An entity's `kind` selects a statically registered application component.
  Optional JSON `parameters` are passed as authored. The app owns the component
  registry, parameter validation and behavior.

### Component pins

```html
<component id="breakable" name="canvas-ir.breakable" declaration="1.1.0" implementation="1.1.0" />
<entity id="clay-screen" kind="breakable" component="breakable" position.x="0" position.y="0">
  <script type="application/json">
    { "parameters": { "width": 3, "opening": 1.3, "broken": true } }
  </script>
</entity>
<resource id="brick" uri="assets/brick.glb" revision="sha256-…" />
```

A `component` element pins a component: its `name`, the `declaration`
version its authored data follows and, optionally, the `implementation`
version that wrote it. An entity names its pin in `component`; its
`parameters` are then the component's authored properties. A resource's
optional `revision` pins the content it was authored against. Pins carry no
code. Four things are separate:

| Concern                                | Where it lives                                                |
| -------------------------------------- | ------------------------------------------------------------- |
| Which dialect the file targets         | The root `profile`, checked by the consumer                   |
| Which data version an instance follows | The `component` pin's `declaration`                           |
| Which code may run for it              | The host's installed catalog and its admission policy (Shell) |
| Which asset content it uses            | The resource's `revision`                                     |

The host passes its installed `ComponentDeclaration`s to `componentStatus`.
An installed declaration reads data of the same major version and an equal or
older minor version; a newer minor version only adds optional properties.
Each pinned instance is `supported`, `invalid` (its data fails validation),
`missing` (not installed) or `incompatible` (saved with a newer or other major
version). `checkComponentWrites` refuses a candidate that changes the
parameters or pin of an instance the host cannot read, before the saved
document is replaced; its placement and every other element stay editable,
and its data is kept as it is. `pinComponent` adds a pin or moves it to an
installed version, in the same transaction as the edit that needs it, so one
undo reverts both. Migration across major versions, replacement of a
component with existing history, and loading code are out of scope here.

#### Declarations, actions and the catalog

A `ComponentDeclaration` is plain data: the component's `name`, its
`declaration` and `implementation` versions, a JSON Schema of an instance's
`parameters` (`properties`), its `actions` and its `events`. An optional
`validate` adds invariants across parameters that a schema cannot state.
`parameterProblems` checks an instance against both. Each action declares
the role that may run it (`author`, `player` or `system`), the schema of its
parameters, and the instance parameters it `writes`. The code is separate: a
`ComponentImplementation` gives a handler per action for one implementation
version.

```ts
const chartV1: ComponentDeclaration = {
  name: "canvas-ir.chart",
  declaration: "1.0.0",
  implementation: "1.0.0",
  properties: {
    type: "object",
    properties: { kind: { enum: ["bar", "line"] }, series: { type: "array" } },
  },
  actions: { addPoint: { role: "author", params: point, writes: ["series"] } },
  events: { picked: { payload: point } },
};
catalog.install(chartV1, chartCode);
client.transact((builder) => {
  runAction(builder, world, {
    catalog,
    request: {
      entityId: "visits",
      action: "addPoint",
      role: "author",
      params: { label: "Tue", value: 5 },
    },
  });
});
```

A `ComponentCatalog` holds what a host has installed, and `install` adds
entries while documents are open. `runAction` runs an action in one
transaction. It refuses an instance whose component is not supported, an
undeclared action, the wrong role, invalid parameters, a missing
implementation and any write outside the action's `writes`. The host maps
people and agents to roles, and agents use the same actions as people.

A room admits a candidate only if it is a valid World. It may not write an
instance the catalog cannot read, leave a written instance invalid, or add an
instance of a component that is not installed. A player may only make the
writes a player action declares. The room reads its catalog at each decision,
so a component installed while people edit applies from then on, and their
other edits go through. The room and its clients must install the same
entries; deciding who may install them, and distributing them, is the
Shell's job.

Runtime state is rebuilt by the host from authored properties. The
[breakable wall](playground-breakable.md) is the worked example: version 1.0
holds its size, passage and threshold; version 1.1 adds `broken`, written
only by the commit action. Damage during play is not saved until it is
committed.

#### Bodies

```html
<component id="body" name="canvas-ir.body" declaration="1.0.0" implementation="1.0.0" />
<entity id="token" kind="movable" position.x="-2" position.y="0" position.z="0">
  <entity id="token-body" kind="body" component="body" position.x="0" position.y="0" position.z="0">
    <script type="application/json">
      {
        "parameters": {
          "mass": 1,
          "friction": 0,
          "restitution": 0,
          "collider": { "shape": "box", "size": 0.4 }
        }
      }
    </script>
  </entity>
</entity>
```

An entity has one component. A thing gains more by composition: a child
element holds each added component. A `body` child (`canvas-ir.body`,
`bodyV1` in `@canvas-ir/world-example/body`) makes its parent physical, with a
typed `mass` (0 is static), `friction`, `restitution` and `collider` (a `box`
with an edge `size`, a `sphere` with a `radius`, or a `capsule` with a
`radius` and `height`). Version 1.1 (`bodyV11`) adds colliders read off the
thing's drawing, for 2D hosts: its convex `hull`, and its `outline` for static
ground. Version 1.2 (`bodyV12`) lets a box have three edges, `extent`, in place
of one `size`. `bodiesOf(world)` reads every body for a physics host,
and refuses one it cannot read rather than guessing. Other consumers keep
bodies as authored.

#### Meshes, lights and surfaces

`@canvas-ir/world-example/room` declares three components for 3D rooms, each
an element placed and turned like any other. A `mesh` (`canvas-ir.mesh`,
`meshV1`) is a `box` with an `extent`, a `sphere` with a `radius`, a
`cylinder` with a `radius` and `height`, or flat `ground` with an `extent`;
it has a `color`, a texture by its element's `resource`, and `unlit` to show
either as it is. A `light` (`canvas-ir.light`, `lightV1`) is `ambient` along a
`direction` with a `ground` color, `directional` along a `direction`, or a
`point` at its position, with a `color`, an `intensity` and `shadows`. A
`surface` (`canvas-ir.surface`, `surfaceV1`) is `width` by `height` meters and
shows the document its element references; `window` names the part it shows.
`roomOf(world)` reads them and refuses one it cannot read, by version or data,
or a surface without a document reference. `buildRoom(scene, room, resources)`
in `@canvas-ir/world-example/room-babylon` builds the meshes and lights in
Babylon.js, `addBodies` makes meshes with a `body` physical, and `moveRoom`
follows edits. The Playground's lighting page and its 3D room are built this
way.

#### Characters

`@canvas-ir/world-example/character` declares a `character`
(`canvas-ir.character`, `characterV1`): a rigged model named by its element's
`resource` (a glTF), with an optional standing `height` in meters. It gains
more as child elements. A `motion` (`canvas-ir.motion`, `motionV1`) plays a
recorded take named by its own `resource`, from `start` seconds, at `rate`,
looping or not, optionally for another `person` the take saw. A `face`
(`canvas-ir.face`, `faceV1`) says what drives the face, the `motion` or a
live `camera`, with expression `weights` held on top. Takes and models stay
resources with a media type and a digest. `charactersOf(world)` reads them,
and refuses a part it cannot read, a part without its resource, or a motion
or face outside a character.

### References and resources

```html
<document
  id="sketch-board"
  format="canvas-ir.world"
  format-version="2"
  target="board"
  revision="1"
/>
<document id="live-board" format="canvas-ir.world" format-version="2" target="board" />
<resource id="badge" uri="samples/badge.svg" type="image/svg+xml" digest="sha256-qv09…" />
<entity
  id="tablet"
  kind="surface"
  document="sketch-board"
  position.x="0"
  position.y="1"
  position.z="0"
/>
```

A `document` element stores a reference, not the other document's content.
The referenced document keeps its own authority, history and permissions,
and no transaction spans both. With a `revision` the reference shows that
revision; without one it follows the latest. `resolveDocument(ref, source,
reads)` opens it through the host's `DocumentSource`, under the viewer's own
grants, and reports `ready`, `missing`, `forbidden`, `unavailable` (the
revision is no longer kept) or `unsupported` (another format, or a format
version this host cannot read).

A `ResourceLoader` loads resources through the host's fetch and reports each
as `loading`, `ready`, `missing`, `forbidden` or `mismatch`; content that
fails its `digest` is not used. `digestOf(bytes)` computes a digest to store.
The worked example is `packages/world-example/test/references.test.ts`: a
tablet World shows a board at a pinned revision and another view of it at
the latest, and loads an SVG sample by digest.

To show a referenced document as a live space that people edit in place, with items the host can drag, see [Mounting other documents in a World](mounts.md).

For the plan to make the World the base for applications built from element packages, see [World as the application base](world-base.md).

### Native drawings

```html
<entity id="drawing:note" kind="drawing" position.x="0" position.y="0">
  <drawing id="drawing:note/ir">
    <group id="note" />
    <op id="note/o0" kind="fill" group="note" paint="#ffd75e">
      <script type="application/json">
        { "transform": …, "path": … }
      </script>
    </op>
  </drawing>
</entity>
```

A `group` carries the Canvas IR group's `parent` and `meta`. An `op` carries
every field of the Canvas IR operation except `id`, which is the element ID.
Element IDs are unique across the world, so the host resolves them first: the
Playground saves each one under its root's name, as the board's scene does.
`projectWorld` validates each drawing as a Canvas IR document and returns it in
`drawings`. Because each operation is its own element, Codec merges concurrent
edits to different operations, or to different fields of one, and undoes one
edit without touching another. A drawing packed into one string parameter
conflicts on any two concurrent edits.

Drawings belong in the document while people edit their strokes one by one.
Large or imported artwork belongs in a resource.

The placement model supports translations and camera targets. Time mapping,
runtime instance identity, render settings and temporary inspection cameras
belong to the execution or viewing application. See the
[world runtime integration issue](https://github.com/animanta/ml-world/issues/8).

## Read, edit, and validate

`openWorldSource` and `openWorldJson` return a Codec table or diagnostics.
`worldToJson` and `worldToSource` save the table. `projectWorld` reads the world,
including resolved entity and camera positions, by stable ID. Forward references
are resolved after the whole document is available. Errors identify the schema
version, invalid field, missing or mistyped target, or placement cycle.

Call `moveEntity`, `moveCamera` or `setViewCamera` with a Codec `ChangeBuilder` to produce
reversible operations. `insertDrawing` adds a drawing to an entity.
`insertDrawingOp`, `insertDrawingGroup`, `setDrawingOp`, `setDrawingGroup` and
`removeDrawingNode` edit one operation or group; the setters write only the
fields that changed. `drawingJson` builds the JSON model node of a drawing. For local editing, apply them with `applyWorldChanges`
and use Codec's `invertChanges` to undo on the resulting table. For collaborative
editing, use Codec's transaction and undo APIs. Register `worldSchema` and
`validateWorldCandidate` with the trusted authority so it checks world references
and placement on the final candidate.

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
  time(): ElementTime; // where the host's playback stands; STILL on a host that does not play
  changed(): void; // the element's items or picture changed: redraw and re-hit them
}

interface MountedElement {
  space(): WorldPosition; // half its size along each axis
  nodes(): readonly ElementNode[]; // items the host may hit, select and drag
  edit(edit: ElementEdit): EditOutcome; // a move or an action, saved in the element's own document
  draw?(time: ElementTime): ElementPicture; // how the space and its items look, as Canvas IR
  models?(): readonly ElementModel[]; // 3D models for free items
  dispose(): void;
}

interface LiveDocument {
  format: string;
  formatVersion: string;
  writable: boolean;
  table(): Table; // the document as it stands now
  edit(write: (builder: ChangeBuilder) => void): EditOutcome; // one transaction, applied here at once
  subscribe(listener: (change: LiveChange) => void): () => void; // hear changes from anyone who has it open
}

interface ElementTime {
  seconds: number; // from the start of playback
  rate: number; // 1 is real time
  playing: boolean;
}

interface ElementPicture {
  space?: IRDocument; // the space and every item not drawn on its own
  nodes?: ReadonlyMap<string, IRDocument>; // items drawn on their own, by node ID
}

interface ElementModel {
  node: string; // a free item
  uri: string; // resolved like a World resource
  mediaType: string; // such as model/gltf-binary
  scale?: number; // mount units per model unit
}

interface LiveChange {
  from: "here" | "elsewhere";
  refused?: string; // an edit made here was turned down by the authority and taken back
}
```

An `ElementNode` has an ID, a frame in the mount's space (position and optional rotation), an `extent` for hit testing and selection, and a `move` rule:

- `free`: the item may also leave the space.
- `within`: it moves only inside the space.
- `fixed`: it does not move.

Exposing items as nodes, rather than as one opaque picture, is what lets the host's gestures work on another format's items in 2D, 3D and AR without the format implementing them.

### Live table

Create a World with **Sample document → A million rows**. In another World,
choose **Add document** and select that material. Click a column heading on the
desk to sort, then click again to reverse. Writers change the source World's
`tableOrder`. Open the original to scroll, select and copy cells. Each view keeps
its own selection. The host stores a `canvas-ir.table-view` pin and the panel
dimensions. A mixed board still uses the ordinary World mount.

### Motion take

Choose **Sample document → Motion take** in a new World. Open it directly
or use **Add document** from a desk. **Next take** cycles through Wave,
Squat and Reach and pinch. **Speed** cycles through full, half and quarter
speed. Both controls update the original World for everyone with it open.

**Play**, **Pause**, **Reset**, **Turn** and seeking on the time bar affect
only your view. The bar shows seconds in the take. At half speed a four-second
take lasts eight seconds. The sample uses built-in scripted takes. To stage
your own recording, use **Choose take** in a 3D scene.

### Pelican Ride

Choose **Sample document → Pelican Ride** in a new World. Open the course
from Materials or use **Add document** on another desk. Toggle **Pedal**
or **Reverse**, then **Flap** to clear the lakes. Fish restore wing stamina.
**Pause** releases the controls. Choose a direction to resume or **Reset**
to start over. In the standalone World you can also hold the arrow keys
and Space, and press R to reset.

The course stores terrain, lakes, fish, signs, checkpoints and crates with
bodies. Each view runs its own race. Riding leaves both documents unchanged.

### Goldberg machine

Choose **Sample document → Goldberg machine** in a new World. Use **Run**
to open the gate. The red ball starts a chain of dominoes that sends the
gold ball to the target. **Change view** switches between the side and
overhead cameras. **Reset** restores the saved starting positions.

Use **Add document** on another desk to play the machine there. Each view
runs independently at 60 physics steps per simulated second. Playback and
camera changes leave both documents unchanged.

### Physics sandbox

Choose **Sample document → Physics sandbox** in a new World. Open it from
another desk with **Add document**. Click **Drop 6 more** in either window
to add pieces to the original. Each crate, ball or star has a body with
its own mass, friction, bounce and collider.

Drag a piece to play locally. Each view runs its own simulation. Reopening
starts from the saved drop positions. [Shared physics sessions](https://github.com/animanta/ml-world/issues/36)
are still planned.

### Paint by numbers

Choose **Sample document → Paint by numbers** in a new World and open it
on another desk with **Add document**. Click a numbered region to fill or
clear it. Click a palette color to do the same for all its regions.
Both windows show the changes. The landscape saves each fill separately
in `paintFills`, keyed by a pixel inside the region. Photos opened with
**Paint my image…** stay local.

### Force graph

Choose **Sample document → Force graph** in a new World. Use **Add document**
on another desk to open it. Drag a node inside the panel to move it in the
source. The links follow on both desks. Drag the background to move only
the panel. Read-only viewers see the same graph with fixed nodes.

In the source, **Force layout** uses the current connections to rearrange
connectable drawings in one edit. The original Playground graph demo still
runs its continuous simulation.

### Sample windows

For either book, the world map, the galaxy or the ten-million-point chart,
choose **Sample document** in a new World and open it with **Add document**
on a second desk. Drag the title to move the window. Scroll inside a book,
pan the map or galaxy, or pinch to zoom the chart before dragging along its
time axis. Ctrl + wheel also zooms the chart.

Navigation stays local and resets on reopen. The desk saves the panel and
its reference. Each viewer needs access to the source. These interactive
views support editing and presentation hosts and have no movie renderer.

### Word links and quotes on the desk

Use **Add document** with a Docong v5 article. Draw an arrow to a word, drag
a word outside the reader to make a quote sticker, or choose **Pin this page**
for a separate window. **Show in document** on a sticker turns the reader to
the linked word and highlights it. A connector has a loose end while its word
is off the current page or access is unavailable.

The optional `anchors()` method returns hit areas in the drawing's coordinate
system. Like nodes, they have stable IDs and half extents. A click can invoke
`activate` locally, `follow` a source via `focusAnchor`, or `open` another view.
Dragging an `offer` outside creates a view of the same authorized document
with the offered parameters and size. The desk saves the reference and
placement. Paging and following a word in an existing reader leave both
histories unchanged. If no reader can follow the word, **Show in document**
adds a reader at that word to an editable World.

The reader reflows static body text into its own pages. It skips comments,
form values and conditional content. A pin follows the first word of its page.
Locators combine a stable block ID with a word fingerprint, occurrence and
repeat count. Replacing the word or changing that count can leave a link
unresolved. Locators are metadata, not a secrecy mechanism. No quote text
is stored in the World. The [v5 schema](../packages/playground/src/world/docong-v5.json)
comes from [Docong 1.2.58](https://github.com/animanta/ml-doc/blob/d0b4b203800c10af5d690208e0cc23050bcd3579/src/shell/published-schema.json).
The test checks its serialized digest against the published catalog.

### Drawing

`draw(time)` returns what the element looks like, as Canvas IR documents, so every host can show it: a 2D host composites the drawings, and a 3D or AR host rasterizes them onto the mount's surface. A drawing uses the space's units, with its origin at the space's centre and y pointing down, as Canvas IR does: (x, y) in a drawing is (x, −y) in the mount's frame.

- `space` holds the space itself and every item not drawn on its own.
- `nodes` holds items drawn on their own, by node ID. Each has its origin at the node's position and is unturned. The host moves and turns it with the node, so a drag shows at once and an item the World placed elsewhere is drawn where it stands.
- `models()` names 3D models for `free` items, for hosts that draw them standing in a room rather than flat.

Both are optional. Without `draw`, a host draws each node as its box and label.

### Time

The host owns time. `context.time()` says where its playback stands (seconds, rate, playing), and the host passes a time to every `draw`. An element never reads a wall clock. In **present** mode the host keeps calling `draw` while playing, so the element animates without writing to its document. In **render** mode the same document and the same time must give the same picture, frame after frame. A host that does not play gives `STILL`: zero seconds, stopped.

### Edits are applied at once

`LiveDocument.edit` is optimistic and synchronous on every host, including Animanta once it opens mounted documents (step 2 below). It applies the write to `table()` at once and returns. The host then sends it to the document's authority, rebasing it over changes from elsewhere. `{ ok: true }` means the edit is applied here. A refusal returned at once means the viewer may not write or the document's rules turn it down. If the authority later refuses an edit already applied, the host takes it back and calls `subscribe` listeners with `refused`. So an element never queues its own edits: it edits, and reads `table()` again whenever it hears a change.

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
- `mountPicture(element, placements, time)` composes an element's drawing into one Canvas IR document, each item drawn on its own placed where the host shows it, for 2D hosts.
- `Playback` is a host's clock for present mode (play, pause, seek, rate), read as an `ElementTime` and passed to the registry as `time`. `renderFrames(element, placements, {fps, count, start})` is a render host's frames: one picture per frame time, the same on every run.

## Publishing an element

An element package from another repository is published as a directory of two files:

- `element.js`: one bundled ES module whose default export is the `ElementPackage`.
- `element.json`: its manifest, with the element's `name`, `declaration` and `implementation` versions, `formats`, `modes`, the `entry` file name and the module's `sha256`.

`bun packages/world-document/scripts/pack-element.ts <entry.ts> <export name> <out dir>` writes both from a module that exports the package. A host that may load code calls `loadElementPackage(<url of element.json>)`: it runs the module only if its bytes match the manifest's digest, returns the package only if it is the one the manifest describes, and otherwise says why. The host then installs it in its `ElementRegistry`.

For multiple views, export `createWorldProvider()` alongside the named element.
The [sample provider](../packages/world-document/test/sample-provider.ts) shows
the schema, hosted format pair, standalone alias, view list and desk scale.
The packer keeps the factory in the same verified module. Its `element` must
be the default export and appear in `elements`. Give each view a unique
declaration name. Each saved pin selects its own view by name and version.

For a World with package pins, call `resolvePinnedPackages(world, trusted, access)`.
Supply the approved manifest URIs and digests from the host’s own catalog.
Only matching pairs trigger a request. Install the successful results in a
registry for this document. Resolution checks the manifest digest before
reading its entry, then the module digest before execution. A different
package with the same component name cannot satisfy an exact pin. A failed
pin leaves the mount read-only without opening its source.

The isolated Animanta editor cannot fetch code. For bundled views the build
uses a content address (`urn:sha256:` followed by the manifest hash in hex)
and the same manifest digest. A changed bundle needs its own pin. Keep
earlier packages available for existing pins or their placeholders will
appear until the matching package is available again.

## The worked example

`@canvas-ir/world-example/mount` holds the first element, `canvas-ir.world-mount`: it mounts another World, such as a board on a table in a room. Its parameters are the space's `width` and `height` (and `depth`) in the mounted World's units, and a `scale` from those units to the room's. Since 1.1, `x` and `y` name the mounted World's point at the space's centre, and `item` the size of an item with no size of its own; `fitWorldMount(world, longest)` picks all of them so a whole board fits. Its items are the mounted World's top-level entities, sized by their `width` and `height` parameters when they have them. A drag inside the space moves the entity in the mounted World's own document, and every mount of the same document sees it. It draws measured native vector artwork inside each item's frame and uses a card for other items. `LocalWorlds` is a host's shelf of World documents open live in one page, used by the Playground and the tests (`packages/world-example/test/world-mount.test.ts`).

The Playground page `mounts.html` shows it in 3D: a board mounted on a table and on a wall of the same room. Dragging a card on the table moves it in the board document, and the wall shows the move. Dragging a card off the board places it in the room, while the board keeps it where it was. Both documents are shown as text beside the view. The page is checked by `packages/playground/scripts/check-mounts.ts`. The room view draws mounts with `MountLayer` (`packages/playground/src/world/mount-layer.ts`). An item is drawn on the front of its mount's panel, the side toward −z in Babylon's left-handed view, and an element whose World has y pointing down turns y up for the mount. When the element draws, the layer paints its space onto the panel and each item it draws on its own onto a card of the item's size; other items are boxes. **Present** on the page mounts the elements again in present mode, turns dragging off and shows **Play**, which runs the page's `Playback` and redraws the mounts at its time.

## Shell picker

Each provider contributes one hosted format and schema pair to the picker. When several views support a document, **Add document** asks which to place. A view is saved by component name and declaration version. Two placements of one document share a connection but keep their own positions and views. Cancelling the view chooser writes nothing.

World references use `canvas-ir.world` and reopen through `runtime-canvas-ir-world`. The editor offers boards on versions 4, 5 and 5.1. Older references without a version require an unambiguous match. A provider can also declare standalone aliases on its views. Unsupported pins, incompatible versions and pinned revisions stay unopened.

The default build includes World and the Docong v5 reader. To add Harmony, run `bun run stage:build` in a trusted Harmony checkout with frozen dependencies and pass that checkout as the fifth argument to `packages/playground/scripts/build-shell-world.ts`. The build checks the packed module against its manifest digest. Its `createWorldProvider()` supplies the hosted schema, views and desk scale. A hosted score uses `runtime-harmony--score` version 1. Saved `harmony.score` references remain readable. The room uses metres directly.

For hosts that can receive trusted packages, `installOffer(offer, access)`
checks the manifest and module digests and matches the offered hosted pair
before registering the provider. Call it before starting the picker and
mount layers. The offer and package access must come from the host. Never
treat a document pin as permission to fetch or run a package.

The [catalog test](../packages/playground/test/provider-catalog.test.ts)
builds a host before packing a new application. Production Animanta still
bundles its providers pending [Shell discovery and verified delivery](https://github.com/animanta/ml-collab-shell/issues/338).

## Desk and timeline hosts

On the 2D desk, **Add document** places a panel near the centre of the view. Click it or choose it in **Arrange**. A blue border marks the selection. **Smaller** and **Larger** scale it about its centre. **Turn left** and **Turn right** rotate it 15° at a time. Drag the background to move it, or drag a card inside, outside and back. Selection leaves history unchanged. Each placement saves its own size, angle and position in the host World.

Use **Arrange → Remove view** to remove the selected panel and its carried items
from this World. The source document and sibling views stay intact. Removing the
last view drops the document reference. Arrows to a removed panel stay loose
even if you add the same source again.

Press **A** and drag an arrow from a desk shape to a card on a mounted board, or the other way around. The end follows the card in that particular view, even when the panel turns or the card moves. A hollow orange circle marks a loose end while the card is missing or the source is unavailable. Reopening the same source restores the connection if the card still exists. The host stores the panel, source and item IDs with the arrow. Linking needs no write access to the source.

Press **S** on a board and click to place a sticker. Open that board on another
desk with **Add document**. Drag the sticker off the panel to place it on
the desk. Its source position stays the same. Drop it back inside to move
the original and clear the desk placement. Ownership stays with the source.

The desk draws `mountPicture` in its overlay. Solid fills, strokes and text
with normal compositing use the item's own saved vector drawing. Images,
filters and drawings that could erase the host use cards. Read-only boards
and drawings with unavailable pins still allow connections. Without access
the desk keeps the panel bounds and hides the contents.

`mountClip(mount, { registry, source, group }, { fps, count, start })` renders a read-only snapshot into a Canvas IR clip. The caller must resolve the authorized revision first. The clip starts at zero and holds each drawing for one frame, sampling the element from `start` seconds. Changes to the source do not update an existing clip.

The [room movie exporter](motion.md#render-a-shot) samples mounted views directly
at the camera clock. The exported MP4 can play in Animatic through a World shot
binding. It contains the rendered view. Editing the source requires a new render.

### Moving ownership (in development)

[Sticker transfer](../packages/playground/src/world/sticker-transfer.ts) prepares
two reversible changes against confirmed board snapshots. The destination
receives the sticker at its own pixel coordinates. The source loses the
sticker. The host updates arrow ends and clears placements across live views.
Conflicting IDs, incompatible pins, child-local arrows or stale snapshots
stop the move. [Tests](../packages/playground/test/sticker-transfer.test.ts)
apply and reverse the pair locally.

The live desk still uses placements. Enabling ownership transfer requires
[Shell linked edits and undo](https://github.com/animanta/ml-collab-shell/issues/357)
to recheck both revisions and permissions and commit the changes together.

## AR table

On the [standalone AR table](https://animanta.github.io/ml-world/ar.html), open
Settings and choose **Показать доску** for the example or load a tagged 2D World file.
Touch a card and drag it on or off the panel. The tracked camera supplies the
picking ray for the same `MountLayer` and `moveItem` used in rooms. Losing the
tracked scene cancels an unfinished drag. **Скачать стол с доской** downloads
a JSON pair of World sources. Reopening it restores both the board edits and
the table placements. These copies stay local. See the [setup guide](ar-table.md).

After touch calibration, enable **Брать карточки щипком** to direct the hand
to cards while the board is visible. Open the hand, aim the index finger,
pinch and move, then release. The index tip picks through the camera image.
The hand and touchscreen share one drag at a time. Losing the hand cancels
its drag. Turning this option off restores hand interaction with physics objects.

## Still to build

1. **Verify live mounts in Animanta.** Shell queues confirmations for up to four pending or open targets. Removing one while another waits has been verified with Docong and Harmony. Test revoking access during use. Repeat the [verified desk and room carry and return](roadmap.md#take-an-item-off-a-mounted-board-or-harmony-stage) on the AR table. Verify score editing with an independent viewer.
2. **Element packages in the Animanta World editor.** Extend the build to additional elements as their packages and schemas become available.
3. **AR controls.** Check pinch and touch on a physical phone and verify live mounted documents in a hosted AR view. Camera access for isolated editors needs [Shell #358](https://github.com/animanta/ml-collab-shell/issues/358).
4. **Animatic integration.** Connect the standalone clip renderer directly to a video timeline and verify a shot with pinned performance and camera takes in the native viewer.

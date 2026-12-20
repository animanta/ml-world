# Toolkit

`@canvas-ir/toolkit` turns pointer input into gestures, moves the view and schedules drawing.
The host owns content, document state, undo and collaboration. [Issue #7](https://github.com/animanta/ml-world/issues/7)
records the extraction from the Playground.

## Shared editor mechanisms

These were checked against Playground at `a174b16` and Harmony (then Harmonica) at [`5bad403`](https://github.com/animanta/ml-harmony/tree/5bad4032ef2577edfd63c1dcb3b93b0a2286ee1b).

- **View.** Playground's `main.ts` used a `view` matrix, pointer zoom by `exp(-dy·0.0015)`,
  `dragstart`/`drag` pan and `setView` for fly and fit. Wheel lines counted as 33 pixels and pages
  as viewport heights. Harmonica's `canvas-workbench/InfiniteCanvasBoard.tsx` used React
  `camera` state (`{x, y, zoom}`), `toWorld()`, drag pan and wheel sign to zoom around the origin
  by ×1.1/×0.9 within 0.45–2.4. The camera effect rebuilt the scene, renderer, router and
  accessibility layer on every change.
- **Input.** Playground used a 3 px drag threshold. Harmonica distinguished note, card and pan
  drags in `dragState` and lacked cancellation. Neither supported pinch.
- **Canvas and actions.** Playground's `draw()` scaled three canvases to device pixels, coalesced
  frames and captured regions for 3D. `AccessibilityLayer.onActivate` handled clicks.
  Harmonica sized its canvas from the container once per effect at device ratio and used
  `AccessibilityLayer` without activation.
- **Cards and tools.** Playground used `CardLayer` in `ui/cards.ts`, `windowFrame` in
  `ui/window.ts` and `ToolHost` in `tools.ts` for preview, snapping and commit. Harmonica drew
  individual frames and called `collabDoc.moveBoardCard()` on every title-bar drag move.
  It had no drawing tools.
- **Connectors.** Playground's [connectors](../packages/toolkit/src/connectors.ts) used
  `edgePoint`, `route` and `drawArrow` to keep endpoints attached. Harmonica's
  `drawConnectorArrow()` used the dominant axis edge, a dashed quadratic curve and a label.

## What the toolkit holds

### The board

Give `Board` (`board.ts`) a stage with stacked board, card and overlay canvases. Optional
inputs include a `CardLayer`, recording and rendering options and snap settings.

- Click the outer group or Alt-click an op. Hover and selection show outlines.
  Drag to snap anchors (Ctrl disables snapping), Shift-lasso to select, Delete to remove.
- Drag empty space to pan. Where content doesn't scroll, wheel to pan or zoom at the
  pointer. Pinch with two fingers. Programmatic navigation uses `flyTo`, `reveal`, `home`.
- V selects. P, R, O, T and A activate pen, rectangle, ellipse, text and arrow.
  Connectors follow moved objects. The board routes keys and pointers across layers,
  updates the accessibility mirror and draws once per frame or by region (`part` for 3D).

### The host contract

Use `BoardHooks` to connect content and history.

- On `changed` (drag end, drawing, connection or removal), commit `board.documents()`
  or save layout. Read individual drawings with `documentOf`. Undo with `board.load(...)`.
- `grab` delegates dragging, e.g. for physics. `expand` and `moved` coordinate related
  objects. `keyAt` and `boxOf` resolve connector targets.
- `bound`, `beforeDraw`, `paint`, `overlay` and `viewChanged` integrate custom content.
  `tooltip` supplies pointer text.

### View, gestures, canvas host and actions

- `Viewport` combines translation and uniform zoom. Use `matrix` for routing and accessibility,
  `device(ratio)` for rendering, `toWorld` and `toScreen` for conversion. Hit-test the
  `Scene` with `viewport.toWorld`. `panBy`, `zoomAt(factor, anchor)`, `zoomTo`, `fit` and
  `setMatrix` apply zoom limits and `clamp(view)` (bounds or centering). On `viewport.onChange`,
  update views and redraw without recording again.
- `wheelPixels(event, pageHeight)` converts deltas to CSS pixels. `WheelGesture` starts a
  burst after 100 ms idle or Ctrl change. Unknown input pans. Learned vertical notch
  multiples and Ctrl+wheel use `wheelZoom(dy)`. Unmodified vertical movement under 50 px
  switches the burst to pan.
- `Gestures` takes down/move/up/cancel by pointer ID. Like `Viewport`, it needs no DOM.
  `bindGestures(element, gestures, { wheel, leave, raw })` supplies captured element-local
  CSS coordinates and wheel input.
  - `press`, `hover`, `tap` and `cancel` distinguish clicks from abandoned presses.
    On cancellation revert previews without committing. A cancelled pointer never taps.
  - After 6 px by default, `dragStart`, `drag` and a single `dragEnd` report `delta` and
    `total`. Hosts choose continuous commits or one at release.
  - A second finger cancels the press or drag. `pinchStart`, `pinch` and `pinchEnd`
    report `scale`, `center`, `pan`, `angle` and shortest incremental `twist` (`wrapAngle`).
    Ignore the remaining finger until all lift.
- `mountCanvas(canvas, { draw, maxPixelRatio, measure })` tracks device size, redraws
  on resize and coalesces frames (`schedule`, `flush`, `dispose`).
- Register host callbacks by ID in `Actions`. Tap paths, mirror Enter and agents invoke
  the same function. Discover actions with `list()`.

### Cards, windows, connectors, tools and controls

- `CardLayer` and `Card` (`cards.ts`) share the board view in a separate, export-free scene.
  Each card has a draggable title frame, clipped wheel scrolling, router and mirror.
  Commit once on `CardOptions.onMove(x, y)`. Restore with `card.position` and `card.moveTo(x, y)`.
  Pass the layer as a `PointerLayer` to `bindGestures(canvas, gestures, { above: layer })`
  to route presses and hovers over cards to the layer first. Playground routes manually.
- `Desktop` (`desktop.ts`) shows icons on that layer. Press to toggle a window (dot means
  open) or run an action. Hosts supply `draw`, `tint`, `show` and `hide`, place and reveal
  windows via `onToggle`, and persist icon drops via `onMoved` and `moved`.
- `Windows` lists frames, expands selection with `with` and moves contents with `moveBy`,
  notifying the host for connector updates. `window.ts` supplies `windowFrame()` (title and
  border) and close controls (`closeBox`, `drawClose`, `inBox`, `TITLE_LEFT`).
- In `connectors.ts`, `route()` aligns attached ends to box edges along the bow. Ends can
  stay loose. `drawArrow()` and `drawRing()` use repeatable wobble or `style: { look: "clean" }`.
  Set `connectorStyle` on the board. Connector `style` controls bowed, straight or rounded
  right-angle paths, width, dashes and open, filled, dot or absent tips. Labels sit beside
  hand-drawn bows or on a pill over clean lines. `arrowPath()` returns geometry, label
  position and end angles. Persist group metadata via `toMeta()` and `fromMeta()`.
- A package can offer [versioned interfaces](../packages/toolkit/src/connectable.ts)
  via a creation tool’s `interfaces` or a drawing’s root `meta.interfaces`.
  Each entry has a name, exact version and JSON data. For example,
  `{ ...CONNECTABLE, data: { outline: "ellipse", ports: { out: { x: 1, y: 0.5 } }, onDelete: "detach" } }`
  puts a port halfway down the right edge. Coordinates are fractions from the top left.
  Start or end an arrow within 22% of the shorter side of a port to pin its name.
  Otherwise the end follows the box or ellipse outline. Missing, ambiguous or
  unsupported offers fall back to the box. Old links keep their original behavior.
  Deleting a target frees the end at its last point (`detach`) or keeps the binding
  for restoration (`retain`). Temporary absence always keeps it.
- [Drawing packages](../packages/toolkit/src/drawing-tools.ts) supply pen, shapes,
  text and connectors. Pass `toolPackages` to `Board` to choose the set. The default
  is `drawingPackages`. An empty list leaves selection available.
  Each [creation tool](../packages/toolkit/src/tool-package.ts) declares its name,
  label, shortcut, cursor and whether it can start on cards. Its `begin` returns
  a session for preview, movement and cancellation. Drag tools commit on `finish`.
  Text keeps the editor open until blur or Enter. Escape discards the draft.
  The board supplies snapping, target keys, group commits and connections.
  Duplicate package IDs, tool names or shortcuts fail during setup.
- Playground adds [stickers](../packages/playground/src/world/stickers.ts) and
  [tabletop pieces](../packages/playground/src/world/tabletop.ts). Use S to place
  or change a sticker. Draw an arrow (A) between it and a rectangle (R).
  A tool can replace its drawing with `host.commit(id, draw, meta)`. The owner,
  piece type and value travel with the recorded drawing. Tabletop pieces opt
  out of arrow attachment with `connectable: false`.
- `controls.ts` mounts buttons, toggles, sliders, swatches, text boxes, fields, headings
  and palette on a `Surface` such as a card. Replace `draw` on buttons, toggles and sliders
  while retaining accessible behavior (`behaviours.ts`).
  - `pressable` activates on release inside, Enter or Space. `checkable` toggles a checkbox
    or switch.
  - `ranged` sets by press or drag (`relative` for knobs). `valueAt` maps tracks, knobs
    or faders. Arrows step, Page Up/Down take larger steps, Home/End select limits.

### Play a round beside a diagram

Place four tiles (I) in a square, a die (D) and a face-down card (C). Try to
close the loop in three rolls. Each click with the die tool rolls again.
Spend each pip on a quarter turn by clicking a tile with I. Spend the whole
roll, splitting turns across tiles however you like. When the paths form a
circle, click the card with C to mark a win. Use V to move pieces. Players
keep count and judge the result. The board saves the visible faces and turns.

### Playback and images

`Playback` (`playback.ts`) powers the motion timeline and bench. `load(duration, frameTimes)`
supports stepping, looping or stopping, restarting from the end and `follow` for external
clocks. Hosts draw `scrubber` and `playButton`. Press or drag to seek, arrows to step,
Page Up/Down for seconds, Home/End for endpoints and Space to play.

`ImageRegistry` (`images.ts`) maps recorded images both ways. Use `describe` for `describeImage`
(key, `src` or generated key, plus traced opacity for hits, snapping and wrapping) and
`resolve` for replay's `images`. `load(key, url)` deduplicates requests and allows retries.
Redraw on `onChange`. `draw(ctx, key, ...)` draws or starts loading.

### Toolbars and inspectors

`boardPanels(board, layer, options)` creates the default toolbar and inspector.
Use `board.tools.entries` for a custom toolbar. The board derives shortcuts
from the same packages unless the host overrides `toolKeys`.
Compose custom `Panel` cards (`panel.ts`) from headings, wrapping button rows, full-width
buttons, controls or custom components. Values come from callbacks. Use `refresh()` for
changed values and `rebuild()` for item changes.

- `inspector.ts` supplies `toolItems` (active tool), `actionItems` (host buttons),
  `styleItems` (fill, stroke, width) and `snapItems` (`SnapControls` via `snapSettings()`).
- `BoardFeed` listens via `board.on(...)` for selected, drawn, mirror, log, tool and changed
  events. It refreshes attached panels with `selectionItems`, `renderItems`, `mirrorItems`
  and `logItems` for selection, last redraw, accessibility tree and log.

### Text input, themes and cleanup

- `TextInput` defaults to a shared hidden textarea (`textSink()`). Supply `new TextSink(parent)`
  or implement `take`, `release`, `active`. The board inherits the card layer's input by default.
- Share one `Theme` across layers. `systemTheme()` follows browser scheme or root
  `data-theme="light"` / `data-theme="dark"`. Override `--bg`, `--panel`, `--text`, `--muted`,
  `--border`, `--accent`, `--accent-fill`, `--hover` and `--hover-fill`. Supply a custom theme
  or `fixedTheme({...})`. Repainting preserves view and state. Widgets read `surface.colors`.
- [Color pairs](color-pairs.md) (`colorPairs` from `@canvas-ir/toolkit/theme` or root) expose
  `fg` and `bg` for 16 families per scheme, e.g. `colorPairs.dark.teal`. Use custom roles
  or `defaultPalette(scheme)`. `bindTheme(root, theme)` sets DOM `--toolkit-*` variables
  and returns cleanup.
- `board.dispose()` and `cards.dispose()` release listeners, resize observers, scheduled
  work, flights, mirrors and renderers. Remove individual cards with `cards.removeCard(card)`
  or `panel.dispose()`. Disconnect feeds with `feed.detach(panel)`. Hosts dispose supplied
  layers and input.

### Importing a part, and React

Import individual modules via `@canvas-ir/toolkit/playback`, `/gestures`, `/viewport`,
`/images`, `/desktop`, `/connectors`, `/controls` and other `src` entries. The root exports
everything except `@canvas-ir/toolkit/react` (optional React 18+ peer).

`useBoard({ board, layer, setup })` returns refs for `<BoardStage refs={refs} style={...} />`
and the mounted board and layer. It creates stage-local input unless supplied. On unmount,
the cleanup returned by `setup(board, layer)` runs before disposal.

### Text that fits its box

`fitText(ctx, text, {width, height, font, weight, min, max, lineHeight, wrap})` returns
lines, font and line height at the largest fitting size (`fits` false if minimum overflows).
`fillFitted(ctx, text, {x, y, width, height, align, ...options})` draws centered or from top left.

### In the playground

During extraction, moving board logic from `main.ts` (1,799 → 1,184 lines) and panels from
`ui/chrome.ts` left [app-specific code](#what-stays-in-the-playground-for-now).
[Playground examples](playground-examples.md) describe gesture mappings in the three.js
room (`space.ts`) and Babylon table.

### The examples

Run `bun run --cwd packages/toolkit example`. These examples use only public exports.

- `packages/toolkit/example` demonstrates draggable connected cards, pointer and mirror
  activation, pan, wheel and pinch. Add cards, bend arrows with a slider or try custom
  knob and round button drawing. Escape or a second finger cancels dragging. Plain-object
  history groups each drag or slider gesture, including control card movement.
- `packages/toolkit/example/board.html` shows hand-drawn and clean labeled dashed orthogonal
  arrows, URL images by key, custom input and `boardPanels` with Undo. Each change stores
  one board snapshot. `dispose` releases board, cards and input. Compare system colors
  with `board.html?fixed-theme`.
- `packages/toolkit/example/react.html` toggles a `useBoard` instance.

CI runs `bun run --cwd packages/toolkit check` in Chromium, including touch and theme paints.
Switch schemes on the [Playground](https://animanta.github.io/ml-world/) and
[spatial desk](https://animanta.github.io/ml-world/?desk). Controls, cards and outlines adapt.
The drawing surface stays light and authored colors and positions persist.

## Usage in Harmonica

A music editor could integrate the public APIs in its input handlers.

- Replace `camera`, `toWorld` and the wheel handler with a `Viewport({ minZoom: 0.45, maxZoom: 2.4 })`, and keep the scene, renderer, router and accessibility layer across view changes. A pan or zoom then calls `renderer.setView` and redraws, instead of re-recording the whole board. Zoom also follows the pointer.
- Card frames and connectors: `Card`'s frame with `onMove` (or a drag preview committed per move), and `route()` with `drawArrow()` in the clean look (dashed, with its label on the line) in place of `drawConnectorArrow()`.
- `Gestures` replaces `dragState`:
  - `press` hit tests for a note, a title bar or empty board;
  - `drag` calls `collabDoc.moveBoardCard` or `viewport.panBy`;
  - `dragEnd` on a note applies the pitch step.

  Pinch zoom comes with it. Whether a card move becomes one Codec operation per move or one at drag end stays Harmonica's choice.

## What stays in the playground, for now

- **Its content:** the demos, the collage, the samples added to the board, the saved layout, and the keys it gives connector ends (icons, content, windows).
- **Its own panel sections:** `ui/chrome.ts` builds the playground's toolbar and inspector from the toolkit's panels and board controls. It adds only the devtools section, pasting SVG, the level-of-detail toggle, its hints and its actions.
- **Its demo icons' pictures:** `ui/features.ts`, the glyph drawn inside each tile and its color. The icons themselves and the demos' frames are the toolkit's `Desktop` and `Windows`.
- **Its 3D hosts:** the floor host for the room in 3D, and the capture of a part of the page for a 3D screen, which it sets on the board.

## Next

The extraction, subpath exports, React hook and text fitting are complete. The next planned
step was [two-camera recording](rooms.md#recording-with-two-cameras). The Rooms guide covers
the current setup and [Motion](motion.md#next) lists remaining capture work.

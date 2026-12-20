# CanvasIR API guide

`canvas-ir` records calls to a Canvas 2D context as a typed, JSON-safe drawing.
Use it for geometry queries, transforms, replay, SVG export and interaction.
See the [design](canvas-ir-design.md) for the recording model and design targets,
or [World documents](world-document.md#native-drawings) for embedding a drawing in a scene.

## Use

```ts
import { RecordingContext, Scene, replayDocument, serializeDocument } from "canvas-ir";

const ctx = new RecordingContext();
ctx.translate(50, 50);
ctx.beginPath();
ctx.arc(0, 0, 20, 0, Math.PI * 2);
ctx.fillStyle = "#0ea5e9";
ctx.fill();
ctx.drawImage(img, 0, 0); // stored by reference: { src, width, height }
ctx.fillText("Hi", 10, 80); // measured when drawn, so geometry needs no fonts

const doc = ctx.getDocument();
const json = serializeDocument(doc);

// Later, in a browser; images are looked up by the src they were recorded with:
replayDocument(canvas.getContext("2d")!, doc, { images: (src) => imageCache.get(src) });

// Anywhere, no browser needed:
const scene = new Scene(doc);
scene.hitTest({ x: 55, y: 50 }); // [{ id: "o0", op }], topmost first
scene.bounds("o0"); // { x: 30, y: 30, width: 40, height: 40 }
scene.queryRect({ x: 0, y: 0, width: 100, height: 100 }); // ["o0"]
scene.transform("o0", { a: 1, b: 0, c: 0, d: 1, e: 10, f: 0 });
scene.queryPolygon(lassoPoints); // ops a lasso touches ("enclosed" for inside only)
scene.intersections("o0", "o1"); // where two outlines cross
scene.anchors("o0"); // vertices, midpoints, centers, extremes, box points
scene.snap(pointer, { radius: 8, exclude: ["dragged"] }); // { point, kind, ids, distance } or null
```

## Groups, events and SVG

`beginGroup` and `endGroup` are extension calls on the recording context. Ops drawn between them belong to the group, groups nest, and a group can carry JSON `meta`. Hits report the op and its group chain, and the scene can bound, move and remove a group as one object. `scene.replaceGroup(id, document)` swaps a group's drawing for a newly recorded one in place, in drawing order, with nested ids prefixed by `id/`: that is how a component that draws itself into a group redraws after a change. Groups are separate from `save`/`restore`.

```ts
import { EventRouter, toSVG } from "canvas-ir";

ctx.beginGroup({ id: "badge", meta: { source: "badge.svg" } });
// ...draw...
ctx.endGroup();

const router = new EventRouter(scene, { view }); // view: world to host pixels
router.on("badge", "drag", (e) =>
  scene.transform("badge", { a: 1, b: 0, c: 0, d: 1, e: e.delta!.x, f: e.delta!.y }),
);
router.on("*", "click", (e) => console.log(e.target, e.path)); // op id, then its groups
canvas.addEventListener("pointerdown", (e) => router.pointerDown({ x: e.offsetX, y: e.offsetY }));
// ...and pointerMove, pointerUp, pointerLeave, pointerCancel (a pinch or pointercancel: no click), wheel, keyDown, keyUp

const svg = toSVG(scene.document, { width: 800, height: 600 });
```

The router dispatches `down`, `up`, `click`, `dragstart`, `drag`, `dragend`, `wheel`, `keydown` and `keyup` like the DOM: capture from `"*"` and the outermost group down to the op, then bubbling back up, with `stopPropagation`. `enter` and `leave` go to each op and group the pointer crosses and don't bubble. Hover and selection state stay with the host.

SVG export keeps arcs and ellipses as elliptical arcs under any transform, and writes groups as `<g data-group>` with their meta. Where SVG has no equal it draws the nearest thing: a conic gradient is a CSS `conic-gradient`, `clearRect` masks out what came before it, and shadows are filters drawn under the shape. Images are referenced by `src`, or by whatever `images` maps it to; an SVG shown with `<img>` needs data URLs.

### Components

A component is an interactive object drawn from state: a button, a knob, a link that highlights on hover. It owns a group, and draws it again through `replaceGroup` whenever its state or its pointer state changes. The ops are output, like pixels; what you change is the component's state, or your own document's object that a component draws.

```ts
import { Components } from "canvas-ir";

const components = new Components(scene, router, { onChange: () => render() });
components.mount({
  id: "save",
  state: { saved: false },
  cursor: "pointer",
  draw: (ctx, state, ui) => {
    // ui: { hovered, pressed, focused, hoveredParts } — hoveredParts names the inner groups under the pointer
    ctx.fillStyle = ui.pressed ? "#1d4ed8" : ui.hovered ? "#3b82f6" : "#2563eb";
    ctx.fillRect(0, 0, 90, 30);
  },
  on: {
    click: (e, c) => {
      c.setState({ saved: true });
      e.stopPropagation();
    },
  },
});
components.move("save", { a: 1, b: 0, c: 0, d: 1, e: 40, f: 0 }); // moves it now and in later drawings
canvas.style.cursor = components.cursor ?? "";
```

Handlers run in capture, before the board's own listeners, so a knob that stops its drags keeps them from moving it. Presses, drags and keys keep reaching a component that redraws mid-gesture under new op ids. A group whose meta has `hitArea: true` makes transparent shapes hit targets (a slider's grip); one with `snap: false` is never snapped to, and `snap` also takes a `filter`. One with `hit: false` is never hit, so a click goes to what lies under it: a map's roads and names over its countries.

### Virtual groups

A `VirtualGroup` is a group too big to record whole: a table of a million rows, a long log, a chart of millions of points. It records only the part of its extent that shows, plus some overscan, and records again when what shows moves past what it drew. Rendering, hit tests, events, the accessibility mirror and export see ordinary ops in an ordinary group, so they all work on the drawn part without knowing about the rest. Clipped (as a scroll container is), it draws exactly what shows, and only the ops crossing the edge carry the clip.

```ts
import { VirtualGroup } from "canvas-ir";

const rows = new VirtualGroup(scene, {
  id: "rows",
  extent: { x: 0, y: 0, width: 860, height: 1_000_000 * 28 },
  draw: (ctx, window) => {
    for (let r = Math.floor(window.y / 28); r * 28 < window.y + window.height; r++) {
      ctx.beginGroup({ id: `r${r}` }); // stable ids: events and selection follow the row across redraws
      ctx.fillText(`Row ${r + 1}`, 10, r * 28 + 18);
      ctx.endGroup();
    }
  },
});
// Scrolled inside a 476-pixel box at (x, y): the transform places the content, the box clips it.
rows.show({
  transform: { a: 1, b: 0, c: 0, d: 1, e: x, f: y - scroll },
  visible: { x, y, width: 860, height: 476 },
  clip: true,
});
```

`window`, `bounds` (the whole extent where it is placed), `refresh()` after the data changed, `update(spec)` and `bind(scene)` for a rebuilt scene. Recording and swapping in 18 rows of 8 ops takes under a millisecond in Bun, however many rows there are; the playground's million-row table is the demo: sorting, range selection, copying as tab-separated text, and the keyboard. A view's `detail` is a level of detail of the host's choosing, passed to `draw` as its third argument; the group draws again when it changes. The playground's chart of ten million readings passes the log2 of readings per screen pixel: above one it draws a bar per pixel from a min/max pyramid, below one a line, and zoomed in far enough a dot per reading that the board's tooltip reads.

See the [Playground examples](playground-examples.md) for a board combining these features.

## Drawings in 3D

`@canvas-ir/three` puts scenes on [three.js](https://threejs.org) meshes and gives one `EventRouter` both. A `Surface` draws a scene into a canvas that a mesh shows as its texture, repainting only after it changed. A `World` is what the router picks from in place of a scene: it casts the camera's ray, lets the nearest mesh take the hit, and where that mesh carries a surface it hit-tests the drawing at the texture pixel under the ray. So a click on a button drawn on a tilted panel has the path button op, button group, panel mesh, stand: it bubbles out of the drawing into the 3D objects that hold it, and a click on a plain mesh goes to the mesh by its `name`. Components work on a surface unchanged, and their events come in the drawing's own units however the panel is turned, through the router's `Pickable.pointAt`; a drag that leaves a flat panel goes on in its plane.

A plane surface stays sharp up close: a `Focus` measures, each frame, which part of it the camera sees and how many screen pixels a unit of it covers there, and the surface draws only that part, at that detail in steps of two, with a margin, adding detail only once the view has rested for 150 ms, so walking up to a board costs no redraws until you stop (`sharp: false` turns it off; `maxSide`, `maxPixels` and `maxScale` bound it).

3D objects get components of their own: `Objects` (in `canvas-ir`, for any engine) mounts a three.js object, a Babylon node or anything with a name, by its name, with a state, a cursor and a `draw(object, state, ui)` that sets its materials or transforms whenever the state or its pointer state (hovered, pressed, focused, and `hoveredParts`, the named parts under the pointer, such as a stand's legs) changes, and its handlers get the router's events while it is on their path, before the router's other listeners, so a drag it takes doesn't also turn the camera. `Objects` and `Focus` are engine-neutral and live in `canvas-ir`; only the ray and the texture are per engine.

`@canvas-ir/babylon` is the same for [Babylon.js](https://www.babylonjs.com): a `Surface` on a `DynamicTexture` (shown unlit, as a screen, or lit with `unlit: false`), and a `World` that picks with Babylon's rays and texture coordinates, reading any flat mesh's plane and uv mapping from its vertices so drags go on past its edge.

See [the Babylon board](playground-examples.md#the-board-in-3d) for physics, tablets and camera controls.
For a canvas over a camera image with a CSS 3D transform, the browser handles compositing and pointer mapping.

```ts
import { Components, EventRouter } from "canvas-ir";
import { Objects, Surface, World } from "@canvas-ir/three";

const world = new World({
  root: scene3d,
  camera,
  size: () => ({ width: canvas.clientWidth, height: canvas.clientHeight }),
});
const router = new EventRouter(world);
const panel = world.add(
  new Surface({ version: 1, ops: [] }, { mesh: panelMesh, width: 480, height: 300 }),
);
const ui = new Components(panel.scene, router, { onChange: () => panel.invalidate() });
ui.mount({
  id: "spin",
  state: {},
  draw: (ctx, _s, hover) => {
    /* a button */
  },
  on: { click: () => (spinning = !spinning) },
});
router.on("cube", "click", () => select("cube")); // a mesh, by name
router.on("*", "click", (e) => log(e.path)); // both: ["spin/o1", "spin", "panel", "stand"] or ["cube"]
const objects = new Objects(router); // 3D components: state, pointer state, draw and handlers
objects.mount({
  object: ball,
  state: { picked: false },
  cursor: "grab",
  draw: (o, s, ui) =>
    ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.set(
      ui.hovered || s.picked ? 0x334155 : 0,
    ),
  on: { click: (_e, h) => h.setState({ picked: true }), drag: (e) => slideOnFloor(e) },
});
canvas.addEventListener("pointerdown", (e) => router.pointerDown({ x: e.offsetX, y: e.offsetY }));
// ...each frame: router.refreshHover(), world.draw(), renderer.render(scene3d, camera)
```

Try the [three.js demo](playground-examples.md#drawings-in-3d) with a mouse or touch screen.

## Rendering

`Renderer` keeps a canvas in step with a scene. It listens to the scene's changes, and each `render()` redraws only where ops were and are now, shadows and filters included, replaying just the ops there, found through the scene's index. Ops out of view are never replayed.

```ts
const renderer = new Renderer(scene, canvas.getContext("2d")!, {
  images: (src) => images.get(src),
  background: "#fff",
});
renderer.setView(deviceMatrix, canvas.width, canvas.height);
scene.transform("g1", { a: 1, b: 0, c: 0, d: 1, e: 5, f: 0 });
renderer.render(); // { mode: "partial", ops: 12, rects: [...] }

renderer.lift(["g1"]); // while dragging g1: cache what is below and above it
renderer.drop();
```

- Damaged areas are redrawn on a scratch canvas the size of the target and copied over, rather than replayed under a clip: Chromium rasterizes a path differently under a clip, so this keeps every pixel away from an edge what a full replay paints.
- `lift(ids)` caches everything below and above the lifted ops as two layers, so a drag frame draws a bitmap, the lifted ops and another bitmap, in the damaged area only. Layers aren't used when something above isn't composited `source-over`.
- A pan by whole pixels moves the canvas's pixels and redraws the uncovered strips. Any other view change redraws everything.
- `copy`, `destination-in` and the other composite operations that clear outside their shape, and filters it can't bound, make a change redraw everything.
- What is too small to see is simplified by default: text under 3 device pixels becomes a bar, ops under half a pixel are skipped, and images shown at under half size are drawn from halved copies. `lod: false` draws everything as a full replay does; `lod: { textBelow, skipBelow, images }` tunes it.

The scene's index is a hierarchical grid: each op sits at the level where its box covers at most 2 x 2 cells, so specks and huge shapes alike are found quickly at any zoom, and moving one is constant time. Groups keep their ops indexed, so moving or removing a group touches only its own ops.

## Tools and demos

- **Where each op came from:** `new RecordingContext({ captureSource: true })` keeps the stack line of the call that drew each op; `getSources()` maps op ids to lines such as `drawBadge (app.js:12:7)`. The playground's Devtools panel lists ops with them, shows an op's state and steps through the drawing.
- **Morph:** `morph(from, to).at(t)` blends two drawings, pairing ops by id or, with `keyByMeta("name")`, by a name on their groups. Transforms turn rather than squash, colors blend in OKLab, paths become matching cubics, and what has no partner fades.

```ts
const m = morph(day, night, { key: keyByMeta("name") });
scene.replaceGroup("scene", m.at(0.4));
```

- **Live transforms:** `scene.setTransform(id, matrix)` places a group (or op) where it is drawn, relative to how it was drawn. Setting it again replaces it, so a body moved by physics sixty times a second is never recorded again and never drifts. Nested live transforms compose, and ops redrawn into a moving group, by a component or `replaceGroup`, are drawn in its moving space.
- **Timeline:** Flash's time model. A `Clip` is drawn keyframes and the morph between each pair (a shape tween), looping or held; `motionAt` keyframes a transform (a motion tween). A `Timeline` runs tracks, each a group with a clip, a motion or a nested timeline on its own clock, and a `Player` plays it with `play`, `stop`, `gotoAndPlay(label)` and scripts on frames.

```ts
const pedal = new Clip(
  crankAngles.map((crank, i) => ({
    at: i / 8,
    drawing: () => drawing("rider", (ctx) => drawRider(ctx, crank)),
  })),
  { loop: true },
);
const timeline = new Timeline(
  [
    {
      target: "bike",
      motion: [
        { at: 0, transform: pose({ x: 0 }) },
        { at: 4, transform: pose({ x: 800 }) },
      ],
    },
    { target: "rider", parent: "bike", clip: pedal, speed: 2 },
  ],
  { labels: { finish: 4 } },
);
new Player(timeline, scene).play();
```

- **Physics:** `@canvas-ir/physics` runs [planck.js](https://github.com/piqnt/planck.js), a port of Box2D, over a scene. `physics.add(id, { collider })` makes a group a body, with its collider read off what was drawn: its box, a circle, the convex hull of what was painted, or for ground of any shape the painted outline itself. `step(seconds)` advances in fixed steps and moves awake bodies by live transforms; `grab`, `drag` and `release` pull a body on a spring; `attach` binds a body built directly with planck (the game's bicycle frame on wheel joints).

```ts
const physics = new Physics(scene, { gravity: { x: 0, y: 980 } });
physics.add("ground", { collider: "outline" });
physics.add("crate");
requestAnimationFrame(function frame(now) {
  physics.step(1 / 60);
  renderer.render();
  requestAnimationFrame(frame);
});
```

- **Embeds:** `ctx.embed(x, y, w, h, { type: "video" })` reserves a place in drawing order for an HTML element. On a canvas it cuts a hole; `EmbedLayer` puts your element beneath the canvas in that hole, so shapes drawn later cover it and earlier ones don't, and lets the pointer through to it.

```ts
const layer = new EmbedLayer(scene, container, canvas, { create: (op) => makeElement(op.content) });
layer.setView(view); // world to CSS pixels
router.on("*", "enter", (e) => e.op?.kind === "embed" && layer.passThrough(e.op.id));
```

- **Accessibility:** give groups `role` and `label` meta (`{ role: "button", label: "Save" }`, or `{ role: "slider", value, min, max }`). `accessibilityTree(scene)` reads them with the text drawn; `AccessibilityLayer` mirrors the tree as DOM over the canvas for screen readers and the keyboard, and `router.focusOn(id)` sends keys to what Tab reached.
- **Charts:** D3 and Chart.js draw into the recorder unchanged (see `packages/playground/src/charts.ts`); every bar and point is an object you can hover and select.

## Images

Canvas replay preserves all three `drawImage` forms. For an SVG with only a
`viewBox`, use `drawImage(image, x, y, width, height)` to fit the whole image
into a known frame. An explicit source rectangle can crop it even when the
rectangle matches the browser’s reported natural size.

Image ops keep normalized rectangles for geometry. The optional `drawMode`
distinguishes an omitted destination size (`natural`) and an explicit crop
equal to the full bounds (`crop`). Older records lack that distinction.
Replay treats an unmarked full rectangle as a scaled whole image and other
rectangles as crops. Custom replay targets still receive nine arguments.

`traceImageOutline(imageData, { threshold, tolerance, minArea })` traces where an image is opaque into rings in its pixel space: pixel edges, simplified to within `tolerance`. Give it to the recording context through `describeImage`, and hit tests, closest points, snapping and text layout use the silhouette instead of the box. `traceImageSource(image, width, height)` does the reading through an `OffscreenCanvas`.

```ts
const recorder = new RecordingContext({
  describeImage: (img) => ({
    src: srcOf(img),
    width: 180,
    height: 140,
    outline: traceImageSource(img, 180, 140),
  }),
});
```

`@canvas-ir/vectorize` is an experiment for flat art and UI screenshots: `vectorize(imageData)` picks a small palette (folding anti-aliased blends of two palette colors into them), traces each color's pixels, and returns a document of fills, largest first, so smaller regions sit on top and larger ones need no holes for them. `curves: true` fits cubic Béziers to the outlines instead of polygons, keeping sharp corners. The pixel run reports how close the replay comes to each source, in both modes; it isn't gated.

For paint-by-number style work it takes a fixed palette and gives back its index map. `palette: [{ id, color }]` assigns every opaque pixel to the nearest color by OKLab distance, adds none and keeps the ids and order (`colors` lists each with its pixel count, unused ones too); `indices` is each pixel's index into `colors`, -1 for transparent, and is what the fills trace. `layout: "regions"` draws each 4-connected area as its own fill, holes kept, with `{ region, color, colorId, pixels }` meta and the `regions` map; `minArea` there folds smaller areas into the neighbour they share the longest border with, in `indices` too. For photos and gradients, `quantize: "kmeans"` clusters `maxColors` colors in OKLab instead of taking the most common ones, and `smooth: radius` runs a Gaussian mode filter over the index map (each pixel takes the color most of its surroundings took), so grain doesn't speckle every region and shading bands come out as smooth shapes. The playground's Paint by numbers demo shows both: a painting matched to a fixed palette, and "Paint my image…" for a picture of your own.

## Regions

`labelRegions(width, height, values, { connectivity: 4 | 8, empty })` splits a labeled image (palette indices, say) into connected regions: a label per pixel, and per region its value, area, bounds and neighbours with the length of each shared border, ids in scan order so the same values give the same ids. `traceRegion(map, id)` traces one region within its bounds, holes included; `traceMask(width, height, inside, { bounds })` does the same for any mask, visiting only the box. `traceBorders(map, { tolerance, curves, cornerAngle })` traces all regions at once: each border between two regions is found, simplified or fitted with curves once and walked forwards by one and backwards by the other, so filling every region (`traceRegionPath(ctx, outlines, id)`, or `regionRings` for points) leaves no gap and no overlap. Junctions and the image's frame stay on the pixel lattice, and a border that would cross another, or turn a region inside out at a junction, goes back to the exact pixel edges. With `tolerance` below 0.5 every pixel's center also stays in its own region; 0 keeps every border exact.

Three options, all off by default, clean up what tracing a photo leaves behind. `detourSize` shortcuts hairpins, where a border pokes out and comes straight back through a neck at most that wide and within four times that size, before fitting; long thin parts such as strands of hair stay. `microLoopSize` removes loops of at most that size that curve fitting tied into a border, keeping the curve's tangents where it joins back up (`removeMicroLoops(pieces, size, closed)` does this to any curve; `simplifyDetours(points, size, closed)` does the hairpins to any polyline). `localFallback` (with `curves`) makes a border that would cross a neighbour smooth less only near where it crosses, so a tight junction doesn't flatten a wave further along the same border. Both sides still share each border, the crossing checks still run, and labels and region ids don't change; a hairpin cut can move an outline further than `tolerance`, so hit-test the paths to find what is painted where.

## Curves

`simplifyPolyline(points, tolerance, closed)` drops points a line stays within `tolerance` of. `smoothPolyline(points, closed)` turns a polyline into cubic pieces through every point (centripetal Catmull–Rom). `fitCurve(points, tolerance, { closed, cornerAngle, cornerWindow })` fits as few cubics as stay within `tolerance`, keeping turns sharper than `cornerAngle` as corners; a `cornerWindow` of a few points measures turns over a span, so a traced pixel staircase reads as a curve and a box keeps its corners. `traceCurve(ctx, pieces, closed)` draws the pieces, straight ones as `lineTo`. For freehand strokes: `traceCurve(ctx, fitCurve(simplifyPolyline(points, 0.5, false), 1), false)`.

## Text layout

`@canvas-ir/text` lays out rich text with [Pretext](https://github.com/chenglou/pretext), so lines break where a browser would break them, and draws it as `fillText` calls into any context, a `RecordingContext` included.

```ts
import { drawTextLayout, layoutText } from "@canvas-ir/text";
import { pathRings } from "canvas-ir";

const layout = layoutText(
  {
    blocks: [
      { type: "heading", level: 2, content: ["Release notes"] },
      {
        type: "paragraph",
        content: [
          "Text can be ",
          { text: "bold", bold: true },
          " or ",
          { text: "code", code: true },
          ".",
        ],
      },
      { type: "list", items: [[{ type: "paragraph", content: ["Lists nest and number."] }]] },
    ],
  },
  {
    container: { x: 0, y: 0, width: 320 }, // or { rings: pathRings(path) } for any shape
    obstacles: [{ rings: pathRings(imagePath) }], // text flows around these
    theme: { fontFamily: '"Inter", sans-serif', fontSize: 16 },
  },
);
drawTextLayout(ctx, layout); // one fillText per run; layout.lines has every line's box and baseline
```

The layout records the Pretext version, the line-breaking engine and every font it measured in `layout.fingerprint`, so a host can tell when a stored layout came from another environment.

Runs can be `underline`, `strikethrough` or `overline`; the lines are filled rects placed where Chromium's DOM places `text-decoration` (`decorationMetrics`), within a pixel. A run with an `href` or a `data` object is drawn in a group of its own, one per line it spans, with `{ type: "text-run", paragraph, run, href, data }` as meta, so a hit names the link. Links take the theme's `linkColor` and are underlined unless `linkUnderline` is off.

```ts
import { LiveText, caretRect, positionAtPoint, selectionRects } from "@canvas-ir/text";

// Text bound to the scene: obstacles are read from it, and update() swaps the block's group.
const live = new LiveText(scene, {
  id: "caption",
  text,
  container,
  obstacles: ["photo"],
  obstacleMargin: 8,
});
live.update();
if (live.dependsOn(movedId)) live.update();

const p = positionAtPoint(live.layout!, point); // { paragraph, run, offset, line }, at a grapheme boundary
caretRect(live.layout!, p!); // { x, top, height, line }
selectionRects(live.layout!, p!, other); // one rect per line, bidi-aware
```

## Storage and geometry

See the [IR data model](canvas-ir-design.md#ir-data-model) and [geometry queries](canvas-ir-design.md#geometry-queries).
These details matter when interpreting results.

- Each op (`fill`, `stroke`, `clear`, `image`, `text`) keeps the transform, drawing state and clip in effect when it was painted. A clip is stored on each op it applies to as a list of paths, so every op stands alone.
- Paints are plain data: a color string, or a gradient or pattern with its stops, geometry and transform as they were when the op was drawn.
- Images are references (`src`, width, height); `describeImage` decides what a reference is, and replay resolves it with `images`. Text keeps its string, font state and the measurement taken when it was drawn; measurement can be injected with `measureText`.
- `arc` and `ellipse` are kept as separate segment kinds, and a path an `arc` or `ellipse` began records that it had no `moveTo`, because browsers rasterize those cases differently.
- Calls follow the Canvas 2D spec: `lineTo` with no subpath acts as `moveTo`, `arc` adds a line to its start point, `closePath` starts a new subpath at the old start, and calls with `NaN` or `Infinity` are ignored.
- Bounds are exact: curve and arc extrema are solved analytically. Hit tests and rect queries are exact for lines and within the flattening tolerance (default 0.1 world units) for curves.
- A hierarchical grid narrows each query to nearby ops, at any object size. Moving or replacing an op recomputes only that op.
- A `clearRect` hides whatever it covers from hit tests. Ops that paint nothing visible (`globalAlpha` 0, or a fully transparent color or gradient) are skipped unless asked for, so a click goes through them to what's underneath.
- Snapping ranks candidates by kind (vertex, intersection, center, midpoint, extreme, baseline, bounds, then the nearest point on an outline), and the nearest within a kind. Anchors come from the recorded segments, so arc centers and curve extremes are exact; intersections are exact for straight edges and within the tolerance for curves.
- `offsetRings` grows an outline with round corners, and `outlineBand` is the strip along it. Text layout uses them for `obstacleMargin` and `padding`.
- A point must be inside every clip path of an op to hit it. Images hit-test as the part of their destination the source covers, or, when their `ImageRef` carries an `outline`, as that silhouette within it; text hit-tests as its ink box from the recorded measurement.

## Support and testing

The [recording context](canvas-ir-design.md#recording-context) supports Canvas 2D drawing
commands, including SVG path data in `Path2D`, browser-style color normalization,
image smoothing and validated JSON round trips. See [rendering](#rendering) for partial redraws,
[tools](#tools-and-demos) for animation, physics, embeds and accessibility, and
[text layout](#text-layout) for rich text and selection.

The workspace separates layout (`packages/text`), physics (`packages/physics`), experimental
vectorization (`packages/vectorize`) and browser tests (`packages/pixel`).

Pixel access (`getImageData`, `putImageData`, `createImageData`) and paints created by another
context are unsupported. Unsupported calls throw `UnsupportedCanvasCallError`. SVG export
supports source-over and blend modes only for compositing.

After [workspace setup](../README.md#development), run `bun run bench` and `bun run test:pixel`.
Set `CHROMIUM_PATH` if Playwright cannot find Chromium. Set `SVG_DEBUG=<drawing name>` to
write the SVG and both renderings to `SVG_DEBUG_DIR`. After changing a text fixture,
[recapture its measurements](canvas-ir-design.md#determinism-tests-and-codecs).

Chromium checks [fixtures](../packages/pixel/src/fixtures.ts) and the [canvg](https://github.com/canvg/canvg)
[SVG corpus](../packages/pixel/corpus) against the [replay criteria](canvas-ir-design.md#recording-context).

- Away from edges, hits must match browser path and stroke tests or painted text and image pixels.
  Traced outlines must match opaque pixels through transformations, crops and smoothing.
  SVG output and partial redraws after random edits must match full replay away from
  anti-aliased edges. Cached layers allow rounding differences.
- Wrapping, line heights and horizontal extents must match DOM layout for Latin, CJK, Thai,
  Arabic, Hebrew and mixed directions. Underlines, line-throughs and overlines must fall within
  one pixel for every fixture font.
- A drag on 10,000 ops must fit a 16 ms frame. Benchmarks cover every query at that size
  and text wrapping around a traced outline.

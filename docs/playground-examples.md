# Playground examples

Open the [Playground](https://animanta.github.io/ml-world/) (`packages/playground`) or [run it locally](../README.md#development).
The board combines the [CanvasIR API](canvas-ir.md) and [Toolkit](toolkit.md).
See [Playground World](playground-world.md) for file formats, migration and scripting.

## The board

Pan and zoom around the collage (`src/collage.ts`). Follow the central flowchart to the reading,
studio, data, map, stars and toy areas. Drawings, text and charts are visible immediately.
Press a demo icon to open its window and fly there. A dot marks open windows. Press again
or use the round close button to close one. Drag windows, content or icons to rearrange them.
Frames and controls move with the demo, and the whole layout pans and zooms with the board.
The browser remembers moves, drawings and deletions. **Save Playground .world** downloads
an editable copy. **Reset layout** clears the saved board and restores the collage.
[Canvas IR and SVG exports](playground-world.md) capture only the drawing.

- Try SVGs rendered with canvg, D3 and Chart.js charts, Canvas shapes, an HTML form and a WebGL cube.
  Hover a rich text link or drag an obstacle to reflow text. A knob, slider and button change the wrapping.
- Explore a million rows, ten million readings or a galaxy of 1.7 billion stars down to a planet's surface.
  Zoom into the map for Wikipedia articles and follow links beside it. Search, select, copy and resize
  _War and Peace_ or the Universal Declaration of Human Rights in 529 languages and 41 scripts.
- Open the day-to-night morph, paint by numbers, force-directed graph or physics sandbox.
  The cycling pelican interpolates eight poses per pedal turn. In **Pelican Ride**, pedal over hills
  and crates on sprung wheels, flap over lakes and catch fish.
- Draw with the pen, rectangle, ellipse, text and arrow tools. **Arrow** (A) connects notes,
  drawings, content, windows and icons. Drop an end on empty space to leave it loose.
  Attached arrows redraw edge to edge with their original bow and wobble.
- Try snapping, hover and selection outlines, SVG and Canvas IR export, Devtools and the accessibility tree.
  The toolbar and scrolling inspector occupy a separate scene excluded from exports. One hidden textarea
  accepts text. Watch what `Renderer` redraws each frame and add 10,000 shapes to test a large board.

## The board in 3D

Choose **View in 3D** or **The board in 3D**. The top-down view shows draggable
footprints of the crates and balls. The camera starts at the current scale and tilts into the
room as the page fades. The board becomes a tabletop. Presses still reach the original page.

### Navigation and tablets

- Click empty table space to set an orbit pin. Grey markers recall recent pins. Drag to orbit,
  right-, middle- or Shift-drag to slide, and scroll to zoom toward the pointer.
  Two fingers slide, pinch about their midpoint and twist.
- WASD or arrows slide, Q/E turn and R/F tilt. **Fly** shows move and look thumbsticks.
  Double-click an object to face it. Double-click the table, press Escape or use
  **Look from above** to return to 2D at the same scale.
- Double-click a window title bar to stand it up as a tablet facing you. Its own renderers
  draw the original interactive window and mark its place on the table. Drag its title bar to
  move it, Shift- or right-drag to turn it, or use two fingers to carry and twist it.
  Pinch or scroll on the face to zoom. The title bar shows the name and zoom.
  The map, stars and rows handle their own wheel events.
- Crates and balls bounce off tablets. Double-click the title bar again to lay the window
  down at its new position. Returning to 2D lays all tablets down.
- [Tracked hands](hands.md) press with a fingertip, pinch to grab or press, and push with
  an open hand. Two pinches act as two fingers.
- **Look with your head** uses MediaPipe and the front camera to estimate eye distance from
  apparent iris size (assuming 11.7 mm). The view shifts through the screen edges as you
  lean around a tablet or look down, keeping the navigation pin fixed.

The table uses two layers of 1024-pixel tiles. Changed tiles in the overview refresh at most
a few times per second. A local `Focus` supplies detail near the camera.

### Physics

**Run the machine** resets the Goldberg machine (`src/machine.ts`) and lifts its gate.
A ball rolls down two ramps through a line of dominoes. The last domino knocks a second ball
onto the Physics icon, opening its window. [Havok](https://github.com/BabylonJS/havok) steps
at 1/60 s independently of frame rate. Destroying moving parts in reverse creation order
lets Havok reuse the same slots and reproduce positions at each step across runs and reloads.

Throw any of the three crates, two loose balls or machine balls and dominoes before, during
or after a run. `Objects` pulls each body toward the pointer every frame and preserves its
velocity on release. Crates display their number and impact count. Pieces that fall to the
room floor return automatically.

## Drawings in 3D

The three.js demo includes three shapes, a CanvasIR control panel with buttons, slider and
swatches, a cube counting clicks on each face and a screen showing the Playground.

- Click the screen to give it keyboard focus. Click elsewhere to walk with WASD, rise with
  E or Space and descend with Q or C. Click the floor to walk there. Double-click an object
  to fly to a fitted front view.
- Stands and shapes highlight on hover. Click to select, drag empty space to orbit, scroll
  to approach and press Escape to release. Drag a stand's legs or back to turn or tilt it.
  Drag a shape to slide it or Shift-drag to turn it.
- On touch, drag to look, pinch to walk and use two fingers to slide sideways or rise.
  Pinch on the screen to zoom the Playground. The left thumbstick moves along your gaze
  and the right looks around. Tap the floor to walk or double-tap an object to approach.
  With a shape selected, twist to turn it or slide to orbit.

A frame behind the 3D canvas copies its canvases into the screen texture on redraw.
`world.pointOn` maps pointer and wheel input to the board. `Focus` requests only the visible
region at the required detail via `canvasIrCapture`. DOM embeds (HTML and WebGL) stay outside
the texture.

## Build and data sources

GitHub Pages publishes from main, where the map can reach Wikipedia. Build locally with
`bun run --cwd packages/playground build`. Keep `index.html`, `game.html`, `space.html` and
`babylon.html` alongside `HavokPhysics.wasm`, `world.bin`, `war-and-peace.txt` and `udhr.txt` in `dist/`.

The map is made with [Natural Earth](https://www.naturalearthdata.com), public domain, draws [OpenStreetMap](https://www.openstreetmap.org/copyright) close in from [OpenFreeMap](https://openfreemap.org)'s vector tiles (© OpenMapTiles © OpenStreetMap contributors), and asks the English [Wikipedia](https://en.wikipedia.org)'s API for its articles as you look (their text is CC BY-SA); `bun run --cwd packages/playground scripts/build-map.ts <folder>` packs its GeoJSON again. The novel is Louise and Aylmer Maude's translation, public domain, from Project Gutenberg's plain text, which `scripts/build-book.ts` turns into a paragraph per line. The declaration comes from the [UDHR in XML](https://efele.net/udhr) project's translations, packed by `scripts/build-declaration.ts` into `dist/udhr.txt`.

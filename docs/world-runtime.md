# Running and observing a world

The execution API provides a root simulation clock, independently mapped child
clocks, fixed-step providers and scheduled events. The observation API can
capture and query a Canvas IR Scene at an established state. The examples use
these APIs together with Codec-backed world documents.

The [original project index](https://github.com/animanta/ml-world/issues/8) links the work on
[document schema and Codec](https://github.com/animanta/ml-world/issues/4),
[clocks and simulation](https://github.com/animanta/ml-world/issues/5) and
[observation and source identity](https://github.com/animanta/ml-world/issues/6).

## Play a movie in a hosted room

Import an MP4 into Materials in [Animanta](https://animanta.com/). In a 3D World,
face the place you want the screen and open **Cinema → Choose movie**. The room
stores one screen with a file reference and SHA-256 digest. **Move screen here**
places it in front of you. **Replace movie** keeps the placement. **Remove screen**
leaves the MP4 in Materials.

Choose **Play movie** to loop silently at normal speed. Drag the time slider to
pause and seek independently of walking, physics and performers. [Camera exports](motion.md#render-a-shot)
sample the movie from time zero on the performance clock, wrapping at its duration,
then restore your viewing position.

The browser loads and verifies the whole MP4 before playback. Use a browser-supported
encoding and a file that fits in memory. Leaving the tab clears the decoder. Returning
reloads the saved movie paused at zero. World checks access every five seconds while
visible, including when paused. A failed check clears the picture. Use **Reload movie**
to try again. An unavailable movie prevents camera export but leaves the room usable.

## Open the browser demos

[World demos](https://animanta.github.io/ml-world/world-demos/) includes
[3D interview](https://animanta.github.io/ml-world/world-demos/interview-3d.html),
[World document](https://animanta.github.io/ml-world/world-demos/document.html),
[Cinema](https://animanta.github.io/ml-world/world-demos/cinema.html),
[Observation](https://animanta.github.io/ml-world/world-demos/observation.html),
[World actions](https://animanta.github.io/ml-world/world-demos/play.html),
and the [World editor](https://animanta.github.io/ml-world/world/).

### Check the browser demos

```sh
bun run --cwd packages/playground build
bun run --cwd packages/playground scripts/check-world-review.ts
```

The script serves production files locally under `/canvas-ir/`. Pass an HTTPS base URL
as an argument to check a deployment instead.

## Run the examples

After [workspace setup](../README.md#development), run these commands from the repository root.

```sh
bun run packages/runtime/example/physics.ts
bun run packages/observation/example/scene.ts
bun run packages/world-example/example/run.ts /tmp/canvas-ir-world-demo
bun test packages/runtime packages/observation packages/world-document packages/world-example
```

The last example prints observation metadata and writes SVGs. Two overlapping shots
share the front-elevation [interview scene](world-document.md#run-the-interview-example)
with separate camera crops and a temporary inspection crop. Cinema uses a Planck visitor
and a silent [Sail rendition](../packages/world-example/fixtures/sail.json)
created for this repository. The local provider admits only `media:sail` revision 1,
checking SHA-256 over compact UTF-8 JSON. Its 72 flattened PNG frames start at
zero and loop at 24 fps. The screen clock reports elapsed seconds, the absolute
frame index, the loop frame and its source timestamp. Capture composites that
frame into the detached SVG alongside World geometry. No audio, editable media
layers or hosted fetch are included. Reload resets playback to 0.25 s. Seek to
2.1875 s to see frame 52 while the visitor continues independently.

[`interview.sequence`](../packages/world-example/fixtures/interview.sequence)
(`canvas-ir.sequence` v1) references the World by ID in one direction only.
Each `shot` places a World view with parent start, source start, duration and optional
rate. A different World, missing view or duplicate placement produces a diagnostic.
Create a second view for a reprise. JSON and tagged round trips preserve shot and
occurrence IDs. Captures retain authored sources.

### Interview cameras in 3D

```sh
bun run packages/world-example/example/serve-interview-depth.ts
bun test packages/world-example/test/interview-depth.test.ts
```

Open the local URL printed by the example. It loads the same v1 interview
fixture and renders one Three.js scene of simple meshes through the two
authored camera poses. Each viewport displays the authored ID returned by
the Three adapter's center ray pick and the projected subject size in pixels.
The second row moves camera A a quarter of the way toward its target. Camera
B keeps its framing. The headless check covers both picks, the projected
bounds and the unchanged document revision, execution clock and fixed-step
count during capture.

Both interview examples map parent time to source time over half-open
placement ranges. At capture, they accept rounding differences on the scale
of the mapping's floating-point operands. They use the established clock
reading in the result. Other source instants require historical state.

## Execution contract

### Tick-indexed world actions

In [World actions](https://animanta.github.io/ml-world/world-demos/play.html), try the bundled
board or edit a 3D `.world` with a `movable`, `destination` and optional `obstacle`.
Move the obstacle, save, then choose **Open play board**. Both selectors use authored IDs.

**Phone input.** Open the [tabletop check](https://animanta.github.io/ml-world/world-demos/play.html?tabletop)
with either board. Print the DICT_4X4_50 sheet, fix anchors 0–3 clockwise from the rectangle's
top left and attach marker 10 to the piece. Choose **Object** for 10 and **Destination**
for the goal. Start the rear camera and slide the piece into the outlined right-center goal.

- **Confirm marked move** requires a fresh in-goal detection after selection or board changes.
  Losing the piece hides its marker and disables confirmation. Losing calibration or
  250 ms without a frame clears all marks and disables confirmation.
- Reacquisition restores eligible proposals. After confirmation, observe the piece outside
  the goal before reentry can trigger another move.

**Command semantics.** Phone, desktop and programmatic hosts submit `move-to` with correlation
and authored IDs. `ActionSession` (`@canvas-ir/runtime/actions`) fixes tick rate at creation
and queues commands only for future ticks. Submission immediately rejects any tick that
isn’t a positive safe integer (`invalid-tick`) or has already been reached (`past-tick`).

1. Submission snapshots JSON values, including null, booleans, strings, finite numbers,
   acyclic records and dense arrays without extra properties. Other inputs return
   `invalid-intent`. Negative zero becomes zero and repeated references become independent
   values. Rules and callers reading outcomes each receive a separate copy.
2. At tick start, decide commands in submission order before stepping. If a rule disposes
   the session, record its decision, discard later commands and skip the backend step.
3. The demo accepts only movable-to-destination requests. Outcomes report acceptance.
   Terminal events report arrival within 1 mm, replacement by a newer move or a stop
   after 30 ticks without beating the best distance by more than 1 mm. The host sets
   these policies.

Codec loads initial state. The Babylon/Havok adapter binds [bodies](world-document.md#bodies)
by ID. Legacy defaults are a mass-1 movable box and static obstacle box. Each disposable
session owns execution, clock, commands, outcomes and transforms. Detached top-down
observations retain IDs and leave time and physics unchanged across crops.

**Replay check.** With identical document, Havok build and command trace, single ticks
and whole-interval advances yield matching ordered decisions and state for this fixture.
This excludes cross-backend, cross-version or cross-device equivalence, timed input capture
and replay without the trace.

```sh
bun test packages/world-example/test/play.test.ts
```

### World clocks and events

Each execution has a caller-supplied ID, root clock starting at zero and its own providers.
Register initialized providers on the instance. All times and intervals use seconds.

- **Advance.** `advanceTo(t)` processes every step and event through `t` inclusive, rendered
  or headless. Step time = registration time + tick index / frequency. Use the same
  computed JavaScript number for exact ties. `advanceRealtime(elapsed, limit)` caps
  progress (default 0.1 s) and returns discarded wall time.
- **Order.** At equal root time, run steps in registration order, then events in insertion
  order, including callbacks appended during delivery. Earlier requests return current
  time and late status for host reconciliation. Cancel events by handle.
- **Failure.** A step or event error stops the instance because providers may have partially
  advanced. Over 10,000 events at one timestamp stops it with `Event delivery limit exceeded`.
  Count across calls until root time advances. Disposal clears events and releases providers
  even after failure.
- **Clocks.** Child rates anchor to parents. Pause holds local time, seek moves the anchor,
  resume continues there. Running descendants follow. Root time controls scheduling and
  fixed steps. Pure sample providers may use any clock, report pending with a reason or
  sample explicit times without advancing clocks or delivering events.
- **Placement.** `sourceTime` maps a half-open parent range using source start and rate.
  Deterministic providers repeat samples at identical source instants. Live simulations
  cannot rewind. Reset with a new instance. Replay requires matching initial state or
  checkpoint, inputs and compatible provider and resource versions.

### Design decisions

OpenTimelineIO expresses a clip's source range in source coordinates and uses
the parent coordinate system for placement. The runtime adopts that separation
through `SourceRange`. The first API uses seconds and positive, constant rates.
Frame and sample conversion belongs to the provider. [OpenTimelineIO time ranges](https://opentimelineio.readthedocs.io/en/latest/tutorials/time-ranges.html)

The paused child clock follows the local-time and hold-time idea in Web
Animations. Harmonica's `PracticeTransport` anchors wall time to musical beat
position and converts elapsed milliseconds using its tempo. Its playback engine
also schedules against a separate audio clock. The runtime supplies local
seconds, while each music provider owns the beat, tempo and audio clock mapping.
[Web Animations timing model](https://www.w3.org/TR/web-animations-1/#timing-model) · [Harmony transport](https://github.com/animanta/ml-harmony/blob/8ef45d73f3a113a70092153f1a659abc6f50f5dd/src/practice/PracticeTransport.ts#L48-L119) · [Harmony audio playback](https://github.com/animanta/ml-harmony/blob/8ef45d73f3a113a70092153f1a659abc6f50f5dd/src/audio/PlaybackEngine.ts#L166-L221)

Godot separates physics ticks from rendered frames. This API uses the same
separation and leaves interpolation to the renderer. Canvas IR's `Player.seek`
is a useful precedent for seeking without running scripts. The Planck example
calls the existing adapter once per scheduled tick. The current Havok machine
continues to configure its engine's own substeps. [Godot physics interpolation](https://docs.godotengine.org/en/stable/tutorials/physics/interpolation/physics_interpolation_introduction.html) · [Canvas IR Player](../packages/core/src/timeline.ts) · [Planck adapter](../packages/physics/src/index.ts) · [Havok machine](../packages/playground/src/machine.ts)

## Commit, retry and restart

A room holds the World as the Codec authority and orders every edit, from
editors and from runtime sessions alike. It does not run the simulation.
`WorldRoom` and `PlaySession` in `@canvas-ir/world-example` show the contract
on the breakable wall and the tabletop challenge.

- A run starts from one World revision and steps physics on its own. It writes
  back only through a commit: one Codec transaction, here `commitBreak`, which
  sets the wall's `broken` and moves its pin to 1.1.
- Provenance. The request's `baseRevision` is the revision the run read. The
  room records the run's tick beside the request ID and the committed revision.
- Retry identity. A commit is a Codec request with a replica and sequence
  number. A retry sends the same bytes. The room answers a request it already
  decided with the stored receipt and changes nothing.
- A changed target. The commit carries guards on what the run read: the wall's
  authored parameters at the base revision. If an editor changes them during
  the run, the room rejects the commit as stale and the run's result stays
  runtime state. A run that already has the edit does not author the commit.
  Edits to other elements are rebased and kept.
- Checkpoint. The room's private checkpoint holds the World's authority state
  (rows, retained transitions, receipts, so the pinned components and
  resources come with it), the provenance log, and each run's resume record:
  base revision, confirmed turns, tick, and its client session with any commit
  in flight. A viewer joins from a bootstrap instead.
- Restart. The room restores from its checkpoint. A run rebuilds its board
  from the base revision, replays its confirmed turns to the same tick and
  state, and resends its commit. The commit applies once whether or not it
  reached the room before the restart.
- Undo. Undoing the commit reverts `broken` and the pin in one step and keeps
  other edits. It does not rewind the run: elapsed ticks, the broken wall in
  the running board and the challenge result stay. Replay means a new run from
  a revision and its inputs.

Hot-apply of authored edits into a running simulation and client prediction
are deferred until a scenario needs them.

## Private regions

An entity's `owner` makes its subtree private. The card table example
(`CardTable` in `@canvas-ir/world-example`) opens a World with a public
`table` and one `hand` per player. It follows the Codec's private tabletop
path: a plain Codec authority whose `authorize` hook re-runs the game rule
and admits only the exact edit it produces for that actor, with
`projectTable` giving each participant only public elements and their own
regions.

- The `playCard` rule moves a card from the player's own hand to the table,
  which makes it public. Playing another player's card, or submitting someone
  else's move, is refused without revealing it.
- A player who reconnects joins from a bootstrap of their current
  projection, not the private events they missed.
- The room keeps each play's envelope while it is in flight. After a restart
  from the room's checkpoint, the rule is installed again, every participant's
  view is the same, a retried play gets its original receipt, and play
  continues.
- The observer's projection is a portable World with no hands. The room's
  checkpoint keeps them and is never sent to a participant.

## Observation contract

A local host can grant `createInterview(source, sequence).agent("read" | "author")`.
Read `capabilities` and call `context()` to discover inputs and the established
clock, then `inspect({ occurrenceId, parentSeconds, entityId })` for a camera pick
and bounds. Only the author grant accepts `move(stateToken, pickedId, position)`
from a current pick. Inspect the reverse shot at the same source time to see the edit.
The shared `@canvas-ir/observation/agent` adapter also accepts a programmatic
capture without edit rights. It provides no isolated trial, media or audio.
See the [saved interview regression](../packages/world-example/test/world-example.test.ts).

Register the scene's source identities when it is built. The observer resolves a
picked operation to its authored source, including through its parent groups.
An unmapped operation has an explicit programmatic source. The result includes
the instance, occurrence, coordinate space, clock readings and state token.

`sceneObservationCapabilities` lists the supported queries and their inputs.
A pick uses a point local to a temporary crop and Canvas IR's existing hit
rules. Bounds use a runtime ID and are returned in scene coordinates. Temporary
cropping translates a detached drawing, so it can use the existing SVG renderer
without interacting with any active camera, document or simulation.

The observer checks the host context and scene revision before and after
capture. Advance the host revision for state changes the Scene does not emit,
such as replacing an authored document. A changed revision or clock produces
a stale result. A host without an established state yields pending. Asking for
a different state token or an isolated probe reports the capability as
unsupported. The built-in capture covers the Canvas IR SVG representation and
marks documents with embedded content or non-default compositing as partial.
External assets need to be available to the SVG viewer. The Three and Babylon
picking APIs inform the separation of runtime identity from local coordinates.
The runnable observer uses Canvas IR's 2D Scene. The optional interview
example has its own Three.js capture and picking code.
[Canvas IR scene queries](../packages/core/src/geometry/scene.ts) · [Three picking](../packages/three/src/index.ts) · [Babylon picking](../packages/babylon/src/index.ts)

## Package boundaries

`@canvas-ir/runtime` has no production dependencies. The physics package is a
development dependency for its runnable provider example. `@canvas-ir/observation`
depends on the Canvas IR geometry and SVG renderer. `@canvas-ir/world-document`
owns the Codec schema and authored operations. The integrated example uses a
small authoring adapter for Codec changes and undo, and registers its physics and
media providers in the host. The optional depth view depends on the Three adapter
only in the example package.

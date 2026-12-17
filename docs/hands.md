# Hands on the board in 3D

The Babylon board (`packages/playground/src/babylon.ts`) accepts joint data from
[AR](ar-table.md), replay or tests. `src/hands.ts` translates it into ordinary pointer
and physics input for the board, windows, tablets and panel.

## The contract

`startBabylon(...)` returns a `BabylonRuntime`. Call `runtime.hands.update(frames, time?)`
once per tracked frame with all visible hands as `{ id, joints, pinch? }`.

- Keep `id` stable. Omission cancels presses and releases held objects.
- Supply 21 MediaPipe `joints` as room-space `Vector3` values (scene units, y up, tabletop y = 0).
  Optionally supply image `pinch` (thumb–index tip distance divided by palm width).
- `time` in ms distinguishes double pinches. Each returned `HandState` reports
  `{ action: "hover" | "touch" | "pinch" | "hold" | "idle", target, gap, pinch }`.
- `runtime.hands.configure(options)` overrides `HAND_DEFAULTS` for `metersPerUnit`,
  pinch and touch thresholds, grab reach, `route`, touch and solid-hand switches.

Hands, controllers and tests can use `runtime.press(phase, pixel, pointer?)` or
`runtime.pressAt(phase, roomPoint, pointer?)`. Touch pointers pair for gestures.
`runtime.toCanvas(roomPoint)`, projection and picking use `scene.activeCamera`,
including AR's `FreeCamera` with tracked pose and intrinsics.

## What a hand does

- **Touch.** The index tip hovers above the nearest table, tablet face or panel,
  presses within `pressAt` (12 mm) and releases beyond `releaseAt` (25 mm).
  Penetrating the table retains contact. Default `route: "ray"` projects the visible tip,
  masking depth error. Experimental `route: "contact"` uses calibrated 3D contact.
- **Grab.** A closed pinch entering `reach` (35 mm) of a crate or ball cancels any drag
  and grabs it. Opening releases it with current linear and angular velocity.
- **Point.** Other pinches click or drag. Double-pinch toggles a window as a tablet.
  Two hands move and twist its title bar, zoom its face or pan, zoom and rotate the view.
- **Push.** Havok uses kinematic index tip, thumb tip and palm bodies. Reappearing bodies
  jump into place before collision to avoid sweeping through objects.

## What the tracker does

Trackers determine marker pose, camera and hand geometry. For a flat hand,
`flatHandScale(cameraPoints, pixels, tablePose, intrinsics)` in `src/ar/flat-hand.ts`
intersects all 21 pixel rays with the table adjusted for local hand thickness.
One frame estimates the multiplier for `metricScale` in `src/ar/hand.ts`.
Check `spread` for flatness.

`ar/scene.ts` handles coordinate conversion, cursor, field bounds, editing and brief
tracking loss. After placement call `hands.configure({ metersPerUnit: scale })`.
AR uses 22/45 mm contact hysteresis. Feed `hands.update([{ id, joints: points.map(room), pinch }])`
on results. Skip missed inference passes instead of sending `update([])`. Call `hands.clear()`
on hide, stop, field edits or sustained loss.

## Looking with your head

Pass eye position to `runtime.viewer.update(eye)` each frame in meters from screen center
(x right, y up, z toward viewer). Send `null` on loss. The view freezes and resumes on
reacquisition. `runtime.viewer.release()` eases back to navigation.

`throughWindow` (`src/viewer.ts`) projects from the eye through screen edges, anchored
at the navigation pivot. Without screen measurements, the first eye position represents
the current view. Relative movement scales with starting distance and `runtime.viewer.strength`
(leaning 10% closer moves the view 10% closer at unit strength).

**Look with your head** uses the front camera (`src/face.ts`) on desktop or handheld.
AR uses rear-camera pose instead.

1. The panel remembers screen diagonal and webcam calibration. Hold eyes one A4 length
   (29.7 cm) away to measure camera angle (default 63°) and account for iris variation.
   MediaPipe estimates distance from 11.7 mm irises, learning outer-corner spacing with
   both eyes open. The 3D corner separation and midpoint tolerate head turns, gaze changes
   and blinks. A One Euro filter smooths each axis.
2. `runtime.viewer.screen` estimates meters from CSS pixels. With a known diagonal,
   use physical dimensions, browser window location and webcam position (default top center).
   A dolly zoom preserves the window plane while matching actual viewing angles.
3. **Your laptop…** (`src/laptop-setup.ts`) models the screen at its aspect ratio and
   chosen diagonal. Drag the lid and webcam to set hinge angle and bezel offset from
   top center. **Window view** places a tenth-scale table at the screen's lower edge,
   compensating for lid tilt to align with the desk.

## Tests

`packages/playground/test/hands.test.ts` covers press, hover, hysteresis, grab, release,
loss and synthetic flat-hand calibration. `test/viewer.test.ts` covers fixed window
corners, parallax, iris distance and filtering.

## Board host and diagnostics

`HandHost.hold(pointer, id, at?, orientation?)` receives a room-space palm quaternion
when the joints form a nondegenerate palm. Existing three-argument hosts remain
compatible. The Babylon host preserves the object's grab offset and relative
rotation, and drives the same dynamic Havok body with bounded linear/angular
velocity. Mouse holds retain their previous behavior. A degenerate palm retains
the previous orientation instead of generating NaNs. An object cannot be grabbed
by two hands at once.

`meshHandSurface` takes mesh-local width/height and room-space edge margins, so
scaled/rotated panel and tablet bounds match their visible geometry.
`hands.contacts` retains up to 60 actual Havok contacts (hand ID, body part, target,
impulse, room-space position/velocity and contact point). `runtime.events` also
records presses routed through the common entry point. The AR trace converts
contacts to table coordinates and retains its existing interaction result format.

Regression tests cover entering a grab zone with an already closed pinch, palm
rotation delivery and degenerate geometry, and scaled/rotated surface bounds.
The AR Chromium scenario exercises the common API with the real Babylon/Havok
scene; camera/hand accuracy on a physical phone still requires device testing.

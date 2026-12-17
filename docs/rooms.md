# Rooms

`packages/rooms` puts the playground on Cloudflare Workers and adds rooms: `/rooms/<name>` opened as a WebSocket joins
that room, one Durable Object per room. It is what lets two cameras on different devices record against one clock, and
it holds a World that people edit together.

## Joining

`wss://<host>/rooms/<name>?name=<label>&role=<camera|viewer|world>`. The room answers with `welcome` (your id and who is
already there), then tells you `joined` and `left` as people come and go.

## Messages

- `{type: "ping", sent}` is answered with `{type: "pong", sent, server}`: the server's clock when it answered.
- `{type: "send", data, to?}` reaches everyone else in the room, or only the peer `to`, as
  `{type: "message", from, data, server}`.

For document edits use the [World protocol](#editing-a-world-together). Unknown messages receive `{type: "error", reason}`. The answers are pure functions in `src/protocol.ts`; the Durable
Object in `src/worker.ts` only carries them, keeping each peer on its socket so the room can hibernate between messages.

## One clock

`estimate(samples)` (`src/clock.ts`) turns pings into the offset from a device's clock to the server's: each ping's
server stamp less the midpoint of its round trip, the median over the quickest quarter. Its accuracy is about half the
quickest round trip. Two devices that each add their offset share the server's clock.

## Deploying

`.github/workflows/cloudflare.yml` builds the playground and runs `wrangler deploy` in `packages/rooms` on each push to
main. It needs the repository secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts edit) and `CLOUDFLARE_ACCOUNT_ID`, and
skips with a notice without them. `bunx wrangler@4.169.0 dev` in `packages/rooms` runs the same worker locally, after a
playground build.

## Editing a World together

On GitHub Pages, append `?rooms=<origin of the worker>` to the
[World editor](https://animanta.github.io/ml-world/world/) URL to connect to a deployed
[rooms worker](#deploying). Enter a room name and choose
**Share live**. The first participant supplies the initial World. Everyone then edits the room's
copy, which persists after departure. There is no clear operation yet. Only full participants
can join. Private regions are unsupported.

The Durable Object orders edits and undo as Codec authority (`RoomWorld` in `src/world.ts`,
using `LiveWorldHost` from `@canvas-ir/world-example/live` and `WorldRoom`). Each `LiveWorldGuest`
joins from a snapshot, previews edits immediately and reconciles accepted transitions and
receipts so concurrent edits converge. Identity comes from the socket. `live-wire.ts` rejects
invalid incoming data.

- Send `{type: "world", data}`. Replies use `{type: "message", from: "room", data, server}`.
  The reserved `ROOM` identity cannot collide with eight-hex-digit peer IDs.
- Set `data.kind` to `world.open` with `world: {id, source}` to seed an empty room and
  join, `world.join` for a snapshot or `world.request` for an edit. Missing Worlds return
  `world.empty`. Opening an unreadable or oversized source returns `world.error`.
- After each change the room saves authority state and up to 64 recent transitions
  across hibernation, restarts and redeploys. The initial source and serialized checkpoint
  each have a [limit](../packages/rooms/src/world.ts) of 1,000,000 UTF-16 code units.
  An oversized checkpoint triggers `world.error` and leaves the previous save in place.
- Presence and selections use peer `send` messages (`LiveState`).
  The editor shows the newest values per participant until they leave.

## Recording with two cameras

1. Place cameras 60–90° apart at chest height, 2–3 m away. Keep the whole body and face
   visible. Occluding the face can interrupt tracking. Nearly parallel rays add little depth.
2. Open the [motion lab](motion.md#the-lab) on each device, start cameras and join the same
   **Room**. GitHub Pages needs `?rooms=<origin of the worker>`. Check camera count and
   clock uncertainty. Follow the calibration prompts below.
3. **Record** and **Stop** on any device schedule all cameras slightly ahead on server time.
   Keep cameras still during recording. Each take's `sync` stores room, camera name, actual
   server time at frame zero and uncertainty in milliseconds, including late starts.
   Add `offsetBetween(take, other)` from `@canvas-ir/motion` to times in `other` to align
   them with `take`. It returns `null` unless both takes have sync data from the same room.

## Depth from two cameras

### Calibration

Follow `CalibrationGuide` (`calibration-guide.ts`) until each movement has enough samples.
Extend arms sideways, raise them overhead, turn and return, then squat. Status counts
paired moments (40 minimum), camera distance, field-of-view fitting and limb length variation
(a few percent is good).

- `calibrate` (`packages/motion/src/epipolar.ts`) starts from the trackers' 3D rotation estimates
  and fits rotation and separation direction by minimizing ray misses. Height in Settings
  determines scale, falling back to tracked limb lengths.
- `CameraRigCalibrator` (`rig-calibrator.ts`) fits field of view initially and again at 160
  moments, then retains it across moves. With insufficient motion keep the setup value.
  Accept a fit only when upper arm, forearm, thigh and shin lengths stabilize clearly and
  at most 3% fewer points fit. A wider view can falsely stabilize a smaller scene
  (Reach and pinch, 1.5× field of view, 1.3 m separation instead of 2.6 m).
  `rig-worker.ts` builds as `motion-calibrate.js` with main-thread fallback in development.
- Rear views may reverse left and right. `two-view-sides.ts` tests both assignments across
  the take (`CameraRig.swapped`). Override per frame only if the miss drops below half.
  Frame-only decisions turned seated hips 40° at 70° separation. Simulated limb errors
  fell from 12° to 2° with consistent swaps and 16° to 4° at 130°.
- The camera whose name sorts first in each pair sends its accepted rig immediately and
  every 5 s. Its peer uses `reversedRig` (`rig-reverse.ts`). Status identifies remote rigs.

### Frame alignment

Cameras exchange server-stamped image points and 3D estimates each frame. Interpolate
between adjacent views. Capture and tracking delays often differ by 50–150 ms.
Every few seconds after calibration, `offsetOf` (`two-view-offset.ts`) minimizes ray misses
and adjusts pairing. Status shows the offset. A simulated 120 ms delay was recovered
within 2 ms, reducing limb error from 3.8° to 2.1°.

Calibration waits for matching remote views (`motion/peer-pending.ts`). Live depth uses
`ViewTrack.ahead` to extrapolate the last 100 ms of motion for up to 250 ms, then drops
that view until fresh data arrives.

### Combining views

- `triangulateFrame` (`packages/motion/src/two-view.ts`) finds closest ray intersections.
  For three or more cameras, calibrate each pair (`peer-views.ts`) and minimize distance
  to all visible rays (`triangulateMany` in `two-view.ts`). Adding a third camera 60° opposite
  reduced simulated error 2.1° → 1.9°, or 3.8° → 2.0° with the second at 130°.
- `level.ts` corrects sensor tilt in camera space and the displayed rig. `two-view-lengths.ts`
  constrains elbows, wrists, knees and ankles to measured or height-derived lengths at the
  closest ray fit, improving direction by a few percent. `two-view-hands.ts` combines hand
  orientation across views or rotates a remote-only hand into local axes at the wrist.
- For [several people](motion.md#several-people), share local IDs. `LivePeople` in
  `live-people.ts` (`motion/peer-people.ts` per camera) averages recent ray distances.
  Matches settle within five frames and follow position swaps. Each person gets all
  available views and independent height.
- **Details** reports multi-view coverage per frame live or per take on replay
  (`metShare`, `metCoverage` in `two-view-coverage.ts`). Two-camera Squat measured
  head 100%, arms 73%, legs 68%, feet 37%. Remaining depth is monocular.

### Recovery and manual adjustment

`RoomSync` retains rigs and retries after 1 s, doubling up to 15 s until connected or **Leave**.
`rig-store.ts` saves local camera name and rigs by room and peer name for immediate reuse.
The first fresh calibration replaces the cached fit. About a second of disagreement after
movement triggers recalibration. Keep the previous view during refitting and accept later
fits only with at least as many matching points. Status shows reuse, retries, replacements
and the last cause (disagreement or changed subject).

Tap a frustum live or in replay (`placeOf`, `packages/motion/src/camera-place.ts`). The local
camera is at the origin. Move or rotate peers with handles, change any field of view with
the orange knob and tap again to hide handles. Releasing recalculates depth (`rigAt`,
`correctedRigs`). Manual adjustments persist until movement or recalibration live, or until
another take opens in replay. **Fit from here** refines the selected camera at fixed field
of view, or every peer when selecting the local camera (`refinedRig` in `two-view-take.ts`,
`from` in `CalibrateOptions`). A simulated 40 cm, 12° error recovered to within 5 cm.

### Replay and diagnostics

Remote frames use the recording camera's clock (`other`, `Take.others` for multiple peers).
`twoViewTake` (`two-view-take.ts`) recalibrates using the entire recording, including footage
captured before live calibration settled.

Each device logs its perspective in `TakeOther.live` (`LiveEvent`, `packages/motion/src/take-live.ts`,
`motion/peer-record.ts`). Logs include initial, new, retained, manual and remote rigs,
rejections, retries and reasons, gaps over 250 ms and each calibration sample's fit, offset,
view age and extrapolation. Scrub the chart below the timeline (`motion/live-chart.ts`).
Green shows fit, orange lag. Blue, grey and red ticks mark accepted, rejected and retried
calibrations. Red bands mark gaps.

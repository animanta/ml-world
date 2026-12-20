# Motion capture experiments

`@canvas-ir/motion` (`packages/motion`) converts camera tracking data into character motion.
Its math layers work independently of any engine. The Playground's **Motion lab** (`motion.html`)
uses Babylon.js and CanvasIR to test and tune them.

The design covers forgiving gestures (point, click, grab, move, rotate, scale), skill-based
gameplay such as jousting, posing models and expressive capture for animation and film.
Target setups include a desktop webcam framing the face, upper body or whole person, a phone
on a stand, a handheld selfie camera and a rear camera aimed at another person, hand or table.
The solver must handle varying angles, distances, occluded body parts, body proportions and
contact with floors and tables.

## Layers

- **Input.** Map tracker output to MediaPipe's 33 body and 21 per-hand landmark names
  (`landmarks.ts`). The browser runs the full pose and hand models. The build downloads
  and verifies them once, then serves them from the page's origin.
- **Takes** (`take.ts`) store frames, setup, image dimensions, facing, field of view and
  mirroring as compact JSON. Video travels separately. Embedded 320 px JPEGs at 4 fps
  let people and models review the same movements across solver versions without video.
- **Setup** (`setups.ts`) describes camera motion, expected framing, stance and support
  (floor, table or neither). Presets cover the cameras above. Hidden legs default to
  seated at a desk.
- **Skeleton** (`skeleton.ts`) defines joints, bones, proportions and rest pose. Coordinates
  are meters from the hip midpoint, y up, z toward the camera, x to camera right.

### Solving a frame

`Solver` (`solve.ts`) optionally [corrects](#the-learned-correction) landmarks before applying
a One Euro filter that trades steadiness against lag. It learns each bone's median clearly visible length and preserves it
by forward kinematics. Missing joints briefly hold their pose, then ease toward the setup's
prediction. Each joint carries confidence and a seen, held or assumed state.

A least-squares fit translates the metric body to align it with image landmarks. For each visible torso or limb bone,
intersect the far endpoint's image ray with the sphere of known length around the placed
near endpoint. Tracker depth selects between solutions and carries more weight for bones
parallel to the image plane. Clamp backward knees to straight to prevent leg flips.
Together these changes cut mean error by 1–8° in most runs (phone-stand Squat 40° → 32°).

Elbows and knees determine twist. Straight limbs use visible knuckles or the chest.
Output includes orientation, rotation from rest and parent-relative rotation. Hands attach
at the wrist, scaled to the person, with pinch and per-finger curl.

### Floor and contact

- **Level** (`level.ts`). Rotate image rays using phone sensor `CameraInfo.up` before placement.
  Assume level without a sensor. MediaPipe points stay upright even at 12° tilt, but camera
  tilt shifts placement and stereo depth. Leveling cut simulated 15° Squat position error
  from 60 cm to under 2 cm.
- **Plant.** On a standing floor setup, flatten the lower foot in its observed heel-to-toe
  direction, even if the heel lifts while the ankle stays low. Phone-stand foot errors
  fell from 23–36° to 3–9°, overall means by 2–3°.
- **Lock** (`foot-lock.ts`, `leg-reach.ts`, disable with `lockFeet: false`). Plant both feet
  within 1 cm of equal height. Keep the lower foot planted until the other is 2 cm lower.
  Shift the body by the average correction and solve each two-bone leg using the existing
  knee direction or, when straight, the foot direction. Locks drift toward observations
  over about 5 s, capped at 8 cm to allow sliding. Phone-stand drift fell from 12–21 to
  2–6 mm/frame (Reach and pinch 20.5 → 2.3, Out of frame 16.8 → 2.4, Wave 12.4 → 5.5).
  Bench angles held, synthetic legs worsened by up to 1°. Squat and Joust already slide.
- **Contact** (`contact.ts`, `hit-body.ts`, `world-objects.ts`, `arm-reach.ts`). Set `world`
  (initially empty) or update `Solver.world` between frames. Boxes and balls collide with
  about 20 torso-scaled capsules covering limbs, hips, shoulders, trunk, head, hands and feet.
  This avoids testing a dense mesh with different proportions. Push penetrating hands out
  and displace hips for hip or thigh overlap. Anchor hands within 5 cm at speeds below 0.6 m/s,
  releasing at 8 cm separation. Follow most tangential drift in 0.7 s, adjust wrists along
  the normal for tracked hand rotation, then solve two-bone arms.
- **Balance** (`balance.ts`, `lean.ts`, `balance`, **Keep the body balanced over its feet**).
  Estimate center of mass from adult segment weights. When standing at ≤0.4 m/s with
  center more than 4 cm from the point 20% along ankles to toes, tilt the torso at most
  15° about the hips. Phone-stand Wave's 16° lean improved (mean error 19.3° → 14.3°,
  spine 16.1° → 4.9°, neck 21.7° → 9.6°). Squat stayed at 28.6°. Synthetic results
  held except the unrealistic heels-weighted squat (+3°). Off pending real takes.

### Retargeting and comparison

`retarget.ts` maps body joints, bones and fingers to a rig's world-space rest pose.
Measure rest and current frames alike, then convert
`world_new = frame_now · frame_rest⁻¹ · world_rest` to parent space. This works for T, A
and arbitrary poses. Babylon's `motion/character.ts` reads glTF skeletons and applies rotations.
`compare.ts` measures per-frame bone angles between takes, mean visible joint acceleration
(shake), visibility fractions and lag.

## The lab

1. Choose **Camera, front** or **Camera, rear**, then **Record** and **Stop** to replay.
   **Save take** downloads JSON and video. **Open take…** accepts both.
2. During recording or replay, enter a label below the character and press Enter.
   It lasts until the next label by the same author. Remove labels on the right.
   Drag the CanvasIR timeline to scrub, press Space to play or pause and use arrows to step.
   **Doing** shows labels above per-part states.
3. Adjust setup, height, smoothing (**still**, **speed**) or **hold** time to solve again.
   **Compare** overlays either the same take without smoothing or another saved take in violet.

CanvasIR draws tracker landmarks, active labels and marks over the camera, video or stills on the left.
Uncertain points appear faint red. Hands use side colors. Select a joint here or on the
character for position and rotation. The right panel reports sources, height, distance,
pinch, curl, visibility, wrist shake, comparison lag and largest bone differences.

The center shows a scaled RobotExpressive (Quaternius, CC0) with a smaller head for arm
visibility. **Rods** shows the skeleton and **Both** overlays it. Left is blue, right red.
Seen rods are solid, held amber, assumed faint grey. The floor follows stance. Camera
frustums show calibrated positions and can be dragged to correct [room calibration](rooms.md).
Choose **Orbit**, **Behind**, **Side** or **As the camera sees** to check image alignment.

### Optional tracking

**Face** outlines the first face in yellow. The [face rig guide](face-rig.md) covers detection
thresholds, expression weights, gaze, head rotation, recording and glTF export.

**Objects** defaults off. MediaPipe EfficientDet-Lite0 (Apache 2.0, 80 COCO classes)
labels orange boxes in `Frame.objects` (`objects.ts`). Filter **Only** by detector names
(e.g. “dining table, cup”, blank for all) or **Only near the hands** by hand/wrist proximity.
Click a box to ignore that kind near that location until **Show ignored**.

Boxes lack depth. After a hand rests 0.3 s inside a table, desk, bench, bed or couch box,
`surfaces.ts` places a contact surface at the hand's underside with the box width at that
depth. It lasts while detected. On `test/table-take.ts` with 3 cm landmark noise, baseline
skin error was 1.8–2.8 cm and 1–20 frames per take penetrated over 1 cm.

- Known table geometry reduced skin error to 0–0.6 cm and wrist error by 0.9–1.9 cm.
- Detected boxes reduced skin error to 1.0–1.7 cm and wrist error by 0.3–2.1 cm.
- Both eliminated deep penetration. At normal noise, baseline hands were within 0.5 cm
  and wrist changes stayed under 3 mm.

### Several people

**People** defaults to one for speed. Choose two or three. Mannequins may need lower
detection confidence than real people. `People` (`people.ts`) matches nearest shoulders
and hips across frames, assigns hands by wrist and retains missing identities for 1.5 s.
The first person anchors the take. Others persist by ID in shared `Frame.people`.
`solvePeople` (`solve-people.ts`) solves each separately. `motion/crowd.ts` draws blue
image outlines and distinct mannequin colors. `motion/framing.ts` centers the group,
adjusting on arrivals and departures live or using mean positions in replay.

For [multiple cameras](rooms.md#depth-from-two-cameras), first detections may differ.

1. Before calibration, `agree.ts` compares elbow, knee, shoulder and hip bends, sorting
   each left/right pair to tolerate swaps. After 10 samples, switch the other camera's
   subject only for a mismatch below 0.7 times the original. Replay reorders frames
   (`agreedTake`). Live calibration restarts if agreement changes. A simulated three-person
   mismatch dropped from 60 cm to within 5 cm.
2. After calibration, `matchPeople` (`two-view-people.ts`) pairs remaining subjects once
   by closest mid-body rays. Replay requires at least five paired observations within
   70 ms of each other and mean ray separation below 20 cm.
   Live matching runs each frame. All observing cameras contribute depth. Reversed
   detection order in simulation gave hip errors within 2 cm versus 60 cm monocular.

## Exporting

In Settings, **Export BVH** or **Export glTF** targets Blender, Maya, MotionBuilder, Unity,
Unreal and Godot. `clipOf` (`packages/motion/src/clip.ts`) samples at 30 fps with one joint
per bone, standing +z T-pose offsets and parent-relative rotations. Hips use floor height
and x/z displacement from the primary person's start (`from`), preserving cast spacing.

- `toBvh` (`bvh.ts`) writes centimeters and Z-X-Y rotation order, one file per person
  (`-person-2`, `-person-3`). Three.js playback matches within 0.01 mm.
- `toGltf` (`gltf.ts`) writes self-contained meters with a skin for armature import.
  `toGltfCast` combines skeletons in one animation. Khronos validation reports no warnings or errors.
- `clip-fingers.ts` adds three joints per digit (`leftIndex1` to `leftIndex3`), matching solved
  directions within 2°. Unseen fingers retain the scaled open-hand rest pose.

## Scenes

**Save scene** writes a [World](world-document.md#characters) using `canvas-ir.motion-scene@1`
(`src/motion/scene-file.ts`, example `fixtures/motion-scene.world`). The `character` references
the mannequin or robot, its `motion` references the adjacent take by media type and SHA-256,
and optional `face` enables expressions. **Open scene** accepts scene, take and optional video,
rejects missing or mismatched takes and restores character, height and face settings.

### Replay two performances together

In [Motion Lab](https://animanta.github.io/ml-world/motion.html), record a take and choose
**Settings → Save take**. Record or open the lead performance, then choose **Add partner**
and select the first recording’s JSON file. The partner starts on the other model. Change
**Partner offset (m)** to move it sideways. Close Settings to see both. Scrubbing moves
both recordings together. The shorter one holds its last frame until the longer one ends.

**Save scene** downloads a World file and two takes. Allow multiple downloads and keep the
original file names. Select all three in **Open scene**. Each character has its own motion
resource and digest. Replacing or removing the partner leaves the lead take alone.
Opening a new lead take or starting live capture clears the partner, so save first.
This workflow uses local files. BVH and glTF export still cover the lead recording and
people captured in it. Hosted staging and animatic shots remain tracked in
[#40](https://github.com/animanta/ml-world/issues/40).

### Stage a take in a hosted room

1. Open or record a take in [Motion Lab](https://animanta.github.io/ml-world/motion.html).
   In Settings, **Export for Animanta** saves a ZIP with the primary camera's lead
   body and hand observations. It excludes video, stills, labels, faces, other people
   and additional camera feeds. Keep the original take for the full capture.
2. Import the ZIP in Animanta Materials. In a 3D World on schema 5.1, open
   **Performers** and choose a take for Lead (blue) or Partner (orange).
   Each role has a separate recording and position. Turn or walk and choose
   **Move here** to place the performer in front of you.
3. Pause or scrub both performances together. The shorter take holds its last frame.
4. Choose **Replace take** to try another recording at the same position. The other
   performer and saved cameras stay in place. Pause before replacing to compare
   at the same time, up to the end of the new performance. Render again to use
   the new performance in a film.
   **Remove** clears one role from this World and leaves its file in Materials.

The room retains a digest and a Materials reference. Each viewer needs access
to each file. The editor clears the figures when the page becomes hidden and
reads the files again on return.

### Save a virtual camera angle or move

In the room’s **Performers** panel, choose **Save angle** to keep your current
view. With the recordings loaded, choose **Record move** and orbit or walk for
one replay. The editor starts at time zero and saves the move at the end.
**Cancel move** discards it. Pausing, hiding the page or changing the saved scene
during recording also cancels the move.

Stop walking and physics, then pick a camera in the panel. Scrub to see its framing
at any performance time. Dragging the room returns to the free camera. Saving again
adds a new camera and view. It leaves the entrance and existing recordings intact.

Each camera looks at a separate `camera-target` entity whose `parameters.track`
holds eye and target positions in metres with times in milliseconds. A single
sample gives a fixed shot. A move interpolates positions between samples and
holds its final angle after the last one. The track records the virtual viewpoint.
Physical capture calibration stays with Motion Lab.

### Direct a camera

In **Performers → Direct camera**, choose **Frame Both**, **Frame Lead** or
**Frame Partner**. World fits the subject’s full recorded movement to the current
window. The other performer and scenery remain visible and can obstruct the view.

- **Azimuth** sets the starting side in room coordinates. 180° looks from −Z,
  90° from +X and 0° from +Z. **Elevation** raises the camera above the subject.
- **Orbit** turns the camera through the signed angle over one replay. Use zero
  for a still. After changing an angle, press the framing button again.
- Scrub the preview or collapse **Performers** for a clear view. **Save framing**
  adds a new camera and selects it. Drag in the room to leave preview without saving.

An authorized browser agent can use these same controls. For example, ask it to
frame both performers from 155° at 8° elevation, orbit 50°, check both ends for
obstructions and save the move. This uses the open editor and its edit permissions.
The saved track keeps its positions if you later move or replace an actor.

### Replay a phone camera move

1. In the [AR table](https://animanta.github.io/ml-world/ar.html), follow the
   [marker setup](ar-table.md). Use automatic tracking and measured marker sizes.
   Once the table is stable, tap **Записать ход камеры**, move the phone, tap
   **Стоп** and then **Скачать ход камеры**. The JSON contains relative camera
   offsets, viewing directions and elapsed milliseconds. Keep this movement
   private. It excludes images, hand data, marker maps and absolute timestamps.
2. In the hosted room, load the performers and select a saved starting camera.
   Choose **Preview phone move** and open `world-camera-move.json`. Scrub or
   resume playback. **Save phone move** adds a separate track and camera.
   Drag the view to leave the preview without saving.
3. The first frame aligns to the camera’s opening pose, even for a moving starting
   camera. One metre maps to one room metre. World keeps the horizon level and
   uses its own lens. A short move holds its final view. A long move ends at the
   performance boundary.

Recording stops at one minute. A tracking gap over half a second cancels the move.
Keep the markers visible and try disabling hand tracking if processing is slow.
The phone shows the AR table during capture. Live framing of the saved World on
the phone is still part of [#40](https://github.com/animanta/ml-world/issues/40).

### Render a shot

In **Performers**, select a saved camera and enter start and end times in seconds.
Leave the end blank to use the full remaining performance. Choose **Render MP4**
and keep the room visible and unchanged. Cancel to return to the previous playhead.
Rendering requires H.264 encoding via WebCodecs and access to the saved recordings.
The silent movie samples the room at 20 fps with a maximum long edge of 960 pixels.

Open every mounted document and wait for edits to save. Each view must support
rendering. World samples a read-only snapshot at the performance time, so a shot
starting at 2 seconds also starts a mounted Harmony Stage at 2 seconds. If a
document changes or closes before download, reopen it and render again. Keep
the same mounted revisions across camera angles and when linking the movies.

Choose **MP4** for the movie alone. **MP4 + shot data** downloads a ZIP with
`shot.mp4` and `shot.json`. The JSON includes private World and history identifiers,
revision, camera, view, performer positions, recording and movie hashes and the
source interval in milliseconds. Mounted views add their local reference, history,
revision and element pins. The movie starts at zero. Render another camera
at the same revision and interval to keep the same performance across angles.
**Discard** clears the in-memory result.

### Watch and switch angles in Animatic

1. Download **MP4 + shot data** for each angle. Extract each ZIP separately,
   rename the movies to distinguish them and import the MP4s into Materials.
2. Reopen the same saved room and wait for its performers. In **Performers → Make
   an animatic**, choose **Add shot.json**, open the local JSON and select the matching
   movie in Materials. Repeat for an optional second angle. World checks the file hash
   and rebuilds the shot identity from the current saved scene. Changing the scene
   requires a new render. The list lasts until you clear it or close the editor.
3. Choose **Download film** and import the resulting `.avml.html` into Materials.
   Open it in Animatic. Each shot plays the interval once, in the order you added
   the angles. With two angles, use **Compare cameras** in the screenplay to change
   either shot independently.

The film references the retained MP4s and includes the World identifier. Keep it
private and keep the movies accessible. A later edit to the room leaves the film’s
existing selections intact. Real capture and phone AR verification remain in
[#40](https://github.com/animanta/ml-world/issues/40).

## The bench

`motion-bench.html` retargets Wave, Reach and pinch, Joust, Squat and Out of frame to the
bundled mannequin (`playground/src/motion`) or an imported rig. MediaPipe and the solver
process each rendered frame. A plain clay mannequin tracks well with the head visible.

**Run all** reports visibility and angular errors against rendered joints for visible endpoints
and all frames. Script-to-render error is separate. Scrub **Front**, **Side** or **Apart**
to compare tracker overlays, solved pose and amber reference at equal scale. Read per-frame
errors, worst bone and estimated height (typically 10% short). Save pictured takes for the lab.

- CI runs `bun run --cwd packages/playground bench` with fresh CPU trackers at 5 fps
  across desk, phone stand and selfie (~1 minute for 15 runs). Fixed order matters.
  `bench/budgets.json` allows 2° slack. Tighten clear improvements with `--update`.
- `?pose=heavy` needs a local 30 MB `pose_landmarker_heavy.task`. It lost to full in
  12/15 runs (desk Wave 27° → 50°).
- `bench tilted` compares 12° upward phone tilt with and without sensor up.
  Bone angles differ by ≤1°. Placement still needs leveling.
- `bench "two cameras"` uses 70° separation and 15 fps for calibration. Errors improved
  for Squat (28.3° → 22.5°), Reach and pinch (15.1° → 11.1°), Out of frame (19.6° → 15.9°)
  and Joust (19.0° → 16.4°). Arm-only Wave lacked calibration motion (19.1°).
  Arm twist remains difficult. See [depth calibration](rooms.md#depth-from-two-cameras).

### The learned correction

Repeated biases include raised forearms pointing toward the camera and exaggerated neck lean.
Enable **Learned correction**, `?correct` on the bench or solver option `correction`.
Default off pending real-person validation. Weights trained on one mannequin load on demand
(`playground/src/motion/correction.json`, 580 KB).

- `bench/collect.ts` pairs rendered bone frames with tracker landmarks from three setups.
  `randomScript` changes arm targets each second, leans and turns, adding squats and leg lifts
  when standing. A batch of 450 movements yields ~14,000 frames in two CPU hours.
  Training used 900 movements, half before and half after adding standing movements.
- `bench/train.py` (NumPy) fits two 256-unit hidden layers to 3D and image points plus
  visibility. `correct.ts` rotates visible torso, neck, upper arm and thigh directions,
  preserving lengths and carrying descendants before calibration and filtering.
  Forearm and shin correction worsened results.
- Held-out seeds (1 in 10) improved from 25° to 14°, thighs 15° to 6°. Unseen scripts
  improved in 13/15 runs (mean 24.0° → 22.5°, planted 23.1° → 21.6°).
  Desk and selfie Joust worsened ~1°. Neck 15° → 8°, thighs 35° → 32°, raised right arm
  43° → 41°, squats 38° → 35°. Adding standing data improved standing error 22° → 17°
  without changing the bench mean. Hidden parts remain uncorrected.

## Calibrating with a watcher

A person or multimodal model can annotate take pictures with labels (`by: "watcher"`)
and timed boxes, lines, arrows or notes in image units. Compare intended movements against
the solved body to identify errors.

## What the tests hold

`synthetic.ts` creates test-only pinhole views with noise, misses and occlusions.
`packages/motion/test/solve.test.ts` checks all five scripts for visible bone error within
a few degrees with or without smoothing, exact lengths, proportions within 3% (1.9 m vs
1.72 m default), hold/assume/reacquire transitions, seated desk legs and pinch/fist/open
classification. Smoothing removes ≥⅔ of shake with ≤2 frames lag. Placement is within
5 cm and exact without noise. `packages/motion/test/retarget.test.ts` checks bone
directions on a double-size rig with arbitrary rest rotations.

## Next

1. **Real takes.** Record each setup, with poses, gestures, occlusions and table and floor contacts, and keep them as a regression set beside the synthetic ones.
2. **The torso at a desk.** A desk webcam rarely sees the hips, so leaning in and turning are not measured yet. They can come from the shoulders' depth and the head.
3. **Contacts.** Feet are planted and hands laid on known or found tables; still to do: other surfaces found from feet and seats, and holding (a hand that loses its tracker following the object it holds). Limiting each point's acceleration to what muscles could do was tried and left out: on the bench and synthetic takes it changed the error by under 0.2°, since the 1€ filter already smooths the shake and the bench's errors are lasting biases, not jumps.
4. **More characters.** A human rig and a Kenney one beside the robot, then a knight and a horse.
5. **Actions.** Point, click, grab, move, rotate and scale, plus gameplay actions, each with a profile from forgiving to strict. The hand code on the board in 3D (`hands.ts`) becomes one of these.
6. **Calibration.** True scale from a known height or the iris (as the head tracking in `face.ts` does), and the camera's field of view measured instead of assumed.
7. **Latency.** Measure end to end, and add a short prediction tuned per action.

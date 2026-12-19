# Playground lighting experiment

Open the [lighting experiment](https://animanta.github.io/ml-world/?lighting)
from the main Playground. The floor loads an offline-baked tile texture as
an emissive material. The movable sphere responds to a real-time point light.
Drag **Time of day** from 04:00 to 23:00 to light the room like a
sunny day: the sun rises warm, is white and high at noon, sets orange and
leaves only the sky and the lamp at night, while the baked floor dims with
it. The hour is saved with the board as the World parameter `hour`; the
viewer adds the sun from it. Turn the **Lamp** off or move it to compare the
two contributions.

**Save .world** writes the board in the `canvas-ir.lighting@1` profile: the
floor and the sphere as `mesh` elements (the floor textured by its resource
reference), and the sky and the lamp as `light` elements, with their authored
positions. **Open .world** restores them. A board saved before these
components, with `baked-floor`, `movable` and `point-light` entities, opens
and is saved in the new form. The preview's light
switch belongs to the viewer and only changes the live rendering. The scene
uses the bundled PNG, so a reopened file can resolve its bake from the same
Playground base path. Imports are validated against the editable range
before replacing the scene. The lamp can move from −3 to 3 and the piece
from −2 to 2 along the x axis.

The browser check compares sampled floor and sphere pixels before and after
changing the lamp, then reopens the saved scene. It reports timing for 24
lamp-position updates with a 390 × 844 viewport and 4× Chromium CPU throttling.
The measurement includes drawing and a one-pixel readback on the emulated
profile. One local run measured a median of 23.3 ms and a p95 of 58.2 ms.

```sh
bun test packages/playground/test/lighting.test.ts
```

[Run the browser checks](world-runtime.md#check-the-browser-demos).

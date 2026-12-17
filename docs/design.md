# World for Animanta

`ml-world` provides the World document format, scene editor, runtime and spatial desk for
[Animanta](https://animanta.com/). Shell manages navigation, identity, sharing and access.
Each format controls how people view and edit its documents, including those mounted in a World.

These scenarios describe the intended product. See [current status](roadmap.md) for what has
been verified in Animanta and [the standalone editor](world-document.md#edit-a-local-world-in-the-playground)
to try editing a local file.

## What people can do with the finished product

### Organize and revisit my work on a spatial desk

I arrange my actual articles, animatics, scores and worlds by association, group related ideas and connect
them. I zoom out to see how projects relate and zoom in to compare individual works. I open a work in its
native viewer to read, watch, listen or enter it, then return to the same point on my desk. I can leave and
resume the saved desk on a computer or phone. Placements follow current works through moves and renames
and respect their access. The desk supports spatial thinking alongside the attention feed and the folder
hierarchy. Viewing the desk through a moving phone in AR is an experiment.

### Create a 3D world that someone else can enter

I open or create a World in Animanta. Using my own assets or realistic materials, I arrange objects, lights
and views, make the scene interactive and see the effects in the same document. I can edit it myself,
collaborate, or ask an authorized agent to make a change and see the result at the same address. I can
reopen the scene, take a portable copy and share it so someone else can enter and interact with the world
under the intended access rules. A world can include a screen playing a saved work on its own timeline.

### Stage and shoot a scene for my film

I stage two characters in a World, record two performances and save them with the scene. I can ask an
agent to set cameras, or use my phone as an AR viewfinder and record the motion of a virtual camera.
I can watch the resulting shot in my animatic, then try another performance or camera move without
recreating the other source or changing what an existing shot uses. Physical capture synchronization is a
recording concern. Virtual cameras, shot occurrences and their clocks can be authored and timed independently.

### Build and share a playable physics game

I use a World and the Playground tools to make an interactive game or playable challenge. I can add,
change and remove pieces with an agent, save and reopen the world, and play and share the resulting game.
The environment participates in the rules. For example, breaking a barrier changes what I can hit or reach.
I can use baked and live lighting together and play on modest hardware. Half-Life 2 is the visual
quality reference. The same game can offer overhead, third-person, fixed and tabletop AR views as
appropriate, with independent camera and input.
The tools support tabletop and arcade-style play with reusable physics, input and observation, while each
game supplies its own rules and timing. Physical objects or marked pieces can be game objects or input
where the game calls for them. Add trajectories, water and fire where they matter to play.

### Create a private tabletop game, play with friends and share the public round

I give an agent artwork and rules and get a playable card game. I invite friends by link and we play the
same table from desktop, phone and phone AR, including picking up, fanning and publicly playing a card.
Each player sees their own hand. An observer sees the shared table and only approved reveals. I can reopen
the room or transfer the portable game and public history without exposing private hands or checkpoints.
I can change rules or presentation with the agent and play again. I can record and share a public view of
a real round. The value is making and trying our own game with friends.

### Work on another document inside a World

I place a score on a table or a page on my desk and edit it with its own tools. Collaborators see
changes in the original document, under its permissions and history. I can move an allowed item
into the room and find it there when I return. Other Worlds can still show the original item in place.
See the [mount contract and remaining work](mounts.md).

## How the system fits together

- [World documents](world-document.md) store authored state, component versions, resources,
  views and timing. [Playground World](playground-world.md) describes the [examples](playground-examples.md), scene profiles and
  [spatial desk](playground-world.md#spatial-desk).
- [Runtime and observation](world-runtime.md) cover clocks, simulation, events, visibility and
  queries. [Rooms](rooms.md) coordinate shared edits and physical camera capture.
- [Toolkit](toolkit.md) (`packages/toolkit`) provides editor controls and gestures. [CanvasIR](canvas-ir.md)
  (`canvas-ir` in `packages/core`) records 2D drawings for rendering and hit testing.
  The `@canvas-ir/*` package scope and `canvas-ir.*` file identifiers remain in use.
- [Quality](quality.md) covers engineering checks and verification of published workflows.
  [Code style](code-style.md) covers implementation conventions.

## Experiments and research

- For staging performances, the [motion lab](motion.md) tests capture, retargeting and
  [face rigs](face-rig.md). The [technology survey](motion-technology-landscape.md)
  records licensing research for potential tools.
- For tabletop play and spatial viewing, the [AR prototype](ar-table.md) tests marker tracking,
  calibration and [hand input](hands.md) on the Playground board.
- For games, the Playground tests [lighting](playground-lighting.md),
  [breakable walls](playground-breakable.md) and [game rules](playground-rules.md).

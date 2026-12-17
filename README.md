# World for Animanta

`ml-world` is the home of [Animanta](https://animanta.com/)'s World format, scene editor,
simulation tools and spatial desk. A `.world` file stores a scene's objects, resources,
cameras and timing so you can edit the scene and play it again.

## Try it

Open the [standalone World editor](https://animanta.github.io/ml-world/world/) and choose
**Interview template**. Select the table, change its coordinates and choose **Apply position**.
Use **Save .world**, then **Open .world** to check the saved scene.

The [Playground](https://animanta.github.io/ml-world/) and [World demos](https://animanta.github.io/ml-world/world-demos/)
run separately from Animanta. See [current status](docs/roadmap.md) for published workflows
and [product design](docs/design.md) for planned ones.

## Development

From the repository root with Git, Bun 1.4.4 and Node 22, build the pinned Codec dependency,
install the workspace and start the Playground.

```sh
bun run bootstrap:codec
bun install --frozen-lockfile
bun run --cwd packages/playground dev
```

Run `bun test` during development. For the full [quality checks](docs/quality.md#the-gate),
install Chromium with `bun run --cwd packages/pixel install-browser`, then run `bun run check`.

## Documentation

- [World files and editing](docs/world-document.md) · [Playground and spatial desk](docs/playground-world.md)
- [Runtime and observation](docs/world-runtime.md) · [Shared rooms](docs/rooms.md) · [Mounting documents](docs/mounts.md)
- [Editor toolkit](docs/toolkit.md) · [CanvasIR 2D drawing API](docs/canvas-ir.md) (`canvas-ir` in `packages/core`)
- [Experiments and research](docs/design.md#experiments-and-research) · [Code style](docs/code-style.md)

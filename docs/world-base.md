# World as the application base

The World is the base layer for applications, above the Codec. An application is a document made of elements from one or more packages. It is not a separate format with its own schema. This page is the plan for getting there and for moving every Playground demo onto it. Each step has an issue, listed at the end, tracked in [#57](https://github.com/animanta/ml-world/issues/57).

## Documents and packages

- **One World format.** What used to be called a format is a **package**: a set of element kinds with their schemas, rules, tools, editors and renderers. A document is any mix of packages, and its component pins say which.
- **Schemas per element, not per document.** Each element's parameters are checked against its own package's declaration, as `parameterProblems` already does. No schema covers the whole document.
- **Rules inside a package.** Elements that need to know a lot about each other, such as a game's cards and tiles, keep those rules in one package.
- **Packages side by side.** A board game package and a diagram package can share one desk without interacting. Each brings its tools to the toolbar.
- **A preset is a locked mix.** "A score" or "a board game" is a document whose pins and root rules are fixed. It is a template, not a different kind of file. Profiles such as `canvas-ir.board@2` become a package's rules for how its elements combine.

## The base element

Every element in a World document has:

| Part                                               | Today                                                | Plan                                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`, `kind`, parent and children                  | Done                                                 |                                                                                                                  |
| Position and rotation in the parent's frame        | Done                                                 | [Parent layouts](world-document.md#parent-layouts-in-version-6-files) in version 6 files, hosted upgrade pending |
| `parameters` checked against the pinned schema     | Done                                                 |                                                                                                                  |
| Actions with role and written fields, events       | Declared                                             | Run generically by the host                                                                                      |
| Component pin                                      | Name, versions, optional package URI and digest      | Trusted runtime delivery by Shell                                                                                |
| `extent`: half-size on each axis                   | Optional since version 4, derived by managed layouts | Every element, written by its package, so a reader without the package keeps its place                           |
| `fallback`: a stored Canvas IR picture or 3D model | Optional since version 4                             | Drawn when the package is missing; without one, a labelled box of `extent`                                       |

**Layout belongs to the parent.** Free 2D or 3D placement is one layout. A flow (text), a time track (a score, a motion take), a list or a grid place their children, so a paragraph or a note stores no x and y.

## What a package gives

| Part               | What it gives                                                       | Example: sticker       | Example: die              |
| ------------------ | ------------------------------------------------------------------- | ---------------------- | ------------------------- |
| Schema             | Shape of `parameters`                                               | text, colour           | faces, value              |
| Actions and events | Methods with who may call them; what it reports                     | `setText`              | `roll` (player); `rolled` |
| Size               | `extent` from parameters                                            | from the text          | fixed cube                |
| Renderers          | One per context: 2D Canvas IR, 3D model, export, video frame, audio | Canvas IR note         | cube with pips            |
| Fallback           | The picture to store in the document                                | flat note              | image of a die            |
| Tool               | How it is created: click, drag a box, draw a path, pick from a list | drag a box             | click                     |
| Editor             | What opens on double-click or Enter                                 | text editor            | face picker               |
| Rules              | What it may hold, where it may sit, which host gestures it allows   | holds nothing; resizes | sits on a tray; no resize |

## Common and package interactions

The host does everything that needs only the base element. A package adds only what depends on its meaning. Its rules can switch a common gesture off but never replace it.

| Interaction                                          | Given by        | Needs from the element          |
| ---------------------------------------------------- | --------------- | ------------------------------- |
| Pan, zoom, orbit, walk, switch 2D and 3D             | Host            | nothing                         |
| Select by click, box or lasso; select inside a group | Host            | `extent`                        |
| Move, resize, turn                                   | Host            | `extent` and a rule allowing it |
| Group, ungroup, reorder, delete, copy, undo          | Host            | rules on what may hold what     |
| Draw a missing element                               | Host            | `fallback` or `extent`          |
| Toolbar of modes                                     | Host            | each package's tools            |
| Create a piece                                       | Package tool    | gesture and starting parameters |
| Edit in place                                        | Package editor  |                                 |
| Behaviour while playing                              | Package actions | runs for the player role        |

## Interfaces between packages

A package can declare a versioned **interface**, and elements of other packages can implement it. Pins cover interfaces the same way they cover elements.

| Interface     | Declared by        | What an implementer gives                    | Without it                                     |
| ------------- | ------------------ | -------------------------------------------- | ---------------------------------------------- |
| Connectable   | connector package  | outline, named ports, what happens on delete | the connector attaches to the edge of `extent` |
| Holds pieces  | board game package | slots or a grid, which pieces fit            | pieces lie freely on top                       |
| Plays in time | playback package   | duration, state at a time                    | shown still                                    |
| Accepts drops | host               | which kinds, where they land                 | dropped beside it                              |

The base level works for every element because it needs only `extent`.

## Three things a World can hold

| What                                   | Built from           | Lives in                              | Can its parts leave it?                          |
| -------------------------------------- | -------------------- | ------------------------------------- | ------------------------------------------------ |
| Package elements                       | World elements       | this document                         | yes, freely                                      |
| An embedded World document             | World elements       | its own World document, embedded live | yes, with a linked move                          |
| An embedded document of another format | its own Codec schema | its own document, in a window         | no; it exposes anchors, offers and views at most |

### Document boundaries

Which document stores an element is decided per subtree, separately from how packages are defined. People and agents choose it, and elements can move across it.

| Question                                 | Answer                                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Which version runs                       | each element runs with the version its own document pins                                                               |
| Moving into a document with an older pin | upgrade that pin, or keep the data and show the element read-only; never downgrade silently                            |
| History of a move                        | add in the target, remove in the source; each operation links the other and undo reverts both                          |
| References across documents              | a reference names the document and the element; hyperlinks, connectors, tablets and mounted windows are all references |
| Target missing, closed or forbidden      | the reference shows loose, like an arrow with a free end                                                               |
| Different permissions                    | elements of a document you can only view stay visible and connectable, not editable                                    |

### Other formats

A document of another format works at one of two levels inside a World:

- **Plain mount:** shown and edited in its window through the [mount contract](mounts.md). This works today.
- **World-aware:** it also exposes
  - **anchors**: stable places such as a word range, a heading or a page, with where each is drawn now, so links, connectors and highlights can attach;
  - **offers**: dragging out gives common forms (a quote linking back, rich text, a picture), and the receiving package takes the form it understands;
  - **views**: a second window on part of the document, such as one page.

A format that wants every World interaction becomes World-native: its parts become package elements under a flow or time-track layout.

## The Playground on this base

A new World opens as an infinite desk seen in 2D or 3D. Every demo is a window with a fixed place on it, and no button leaves the World. Each window is an embedded document that also opens alone. The Playground becomes a World that embeds its sample documents in their current places.

| Demo                                                         | What it proved                                                          | Becomes                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| Pen, shapes, text, arrows                                    | native drawings in a World                                              | drawing and connector packages                                 |
| SVG, D3, Chart.js, canvas shapes, HTML form, WebGL cube      | foreign content as Canvas IR or embeds                                  | content elements                                               |
| Reflowing text with knob, slider and button                  | live text layout and controls                                           | text and control elements                                      |
| Day-to-night morph, cycling pelican                          | interpolation, posed animation                                          | animated elements                                              |
| World map with Wikipedia                                     | vector tiles and live data across zoom levels                           | a document around a map element                                |
| _War and Peace_, the declaration in 529 languages            | huge text, 41 scripts                                                   | a document around a book element (flow layout)                 |
| A million rows                                               | a table fast at any size                                                | a document around a table element                              |
| Ten million readings                                         | fast plotting of large series                                           | a document around a series element                             |
| The galaxy down to a planet                                  | zoom across scales                                                      | a document around a sky element                                |
| Paint by numbers                                             | vectorizing a photo                                                     | a document around a painting element                           |
| Force graph                                                  | live layout of linked nodes                                             | a document of graph elements using Connectable                 |
| Physics sandbox, Pelican Ride, Goldberg machine              | bodies, levels and repeatable physics as World files                    | World documents                                                |
| Rules, Breakable                                             | one level under turn and clock rules; runtime damage versus saved state | one small game played both ways, breaking the wall as the goal |
| Lighting                                                     | baked and live light                                                    | a room with a sun from dawn to night                           |
| Motion lab, face check, motion bench                         | capture and solving                                                     | a document around a motion take (time-track layout)            |
| View in 3D, Drawings in 3D, AR table, head and hand tracking | views of a World                                                        | host views, not documents                                      |
| Spatial desk                                                 | windows with fixed places                                               | the desk every World starts as                                 |

The starter 3D room is removed: a 3D World is the same desk with its windows standing as tablets.

## Steps

Each step is one issue. The base comes first so that other applications can build packages against it while the Playground moves.

1. `extent` and `fallback` on the base element (schema version 4). ([#47](https://github.com/animanta/ml-world/issues/47))
2. Package URL and digest in pins; load packages per document. ([#48](https://github.com/animanta/ml-world/issues/48))
3. Package contract: renderers per context, tools, editors and rules, with the host's toolbar and selection driven by packages. ([#49](https://github.com/animanta/ml-world/issues/49))
4. Layout chosen by the parent: free, flow, time track, list, grid. ([#50](https://github.com/animanta/ml-world/issues/50))
5. Interfaces between packages, starting with Connectable. ([#51](https://github.com/animanta/ml-world/issues/51))
6. Proof: sticker, shape and connector packages plus a board game package on one desk. ([#52](https://github.com/animanta/ml-world/issues/52))
7. Embedded subtrees and document boundaries: linked moves, cross-document references, version and permission rules. ([#53](https://github.com/animanta/ml-world/issues/53))
8. World-aware embedding for other formats: anchors, offers and views. ([#54](https://github.com/animanta/ml-world/issues/54))
9. The Playground as a desk of embedded documents, without page-swapping buttons or the starter room. ([#55](https://github.com/animanta/ml-world/issues/55))
10. Showcase demos for Rules, Breakable and Lighting. ([#56](https://github.com/animanta/ml-world/issues/56))

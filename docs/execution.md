# World delivery plan

Use [product design](design.md) for intent, [the application architecture](world-base.md)
for the package model and [product status](roadmap.md) for verified workflows.
[Open issues](https://github.com/animanta/ml-world/issues) hold acceptance checks and evidence.
This plan gives the order of work. Recheck issue state and production before resuming.

## Current milestone

From a blank World on Animanta, place a Harmony score and a Painter document on
one desk. Edit each in place and see the same changes in its standalone editor.
Reopen the desk and verify the chosen views and positions. Each source keeps
its own permissions and history. A newly registered compatible provider must
work with the same World build.

**Next step** — [#59](https://github.com/animanta/ml-world/issues/59).
Connect the tested provider loader to [Shell discovery](https://github.com/animanta/ml-collab-shell/issues/338)
when verified delivery is available. Check a new provider on the unchanged
production editor, then repeat with [Painter](https://github.com/animanta/ml-painter/issues/5).

World 2.3.1 verified [Harmony editing](roadmap.md#edit-a-harmony-score-inside-a-world)
on the desk and in a room. Disconnecting the score left a second board live.
On reopen both panels returned in place. Earlier checks covered native sizing
and fallback, separate consent and a carried item staying in one World.
Read-only and revoked access have been simulated locally. The [catalog test](../packages/playground/test/provider-catalog.test.ts)
covers two views from a package built after the host.

## Order of work

| Outcome                              | Issues             | What to establish                                                             |
| ------------------------------------ | ------------------ | ----------------------------------------------------------------------------- |
| Discover and mount providers         | #59, #42           | Trusted offers, authorized picker, live edits and reopen                      |
| Open documents with missing packages | #47, #48           | Persist sizes and fallbacks, resolve pins and verify integrity                |
| Use packages from different apps     | #49, #54           | Renderers, tools, views, anchors and offers                                   |
| Combine packages on one desk         | #50, #51, #52, #53 | Layout, common interfaces, interoperability and moving items across documents |
| Revisit real work                    | #29, #55           | Preserve placements, selection and viewport through navigation                |
| Create scenes and shots              | #39, #40           | Shared 3D scenes and Animatic playback                                        |
| Play together                        | #36, #41, #22      | Authoritative simulation, private state and playable games                    |
| Evaluate and demonstrate             | #56, #38, #24      | Showcases, phone AR and lighting on representative devices                    |

[#57](https://github.com/animanta/ml-world/issues/57) tracks the application architecture.
Work on prerequisites as needed. Completing the first milestone leaves the
AR, timeline and cross-World transfer checks of #42 to verify separately.

## Resume conditions

- The isolated editor currently builds its provider list ahead of time. A
  published format alone does not supply a compatible element package.
  When Shell provides discovery, pass approved offers to `installOffer`
  before creating the picker and mount layers. Repeat the [catalog checks](mounts.md#shell-picker)
  with a provider registered after the World release.
- Run #46 checks alongside releases when a physical phone and independent
  permission changes are available. Keep emulated touch evidence separate.
- Recheck delegated preview persistence when Shell supports owner preview
  writes for delegated editors. This does not block provider work.

Update the next step and resume conditions when the work changes. Put release
evidence in the relevant issue and keep private document details out of this file.

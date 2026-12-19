# Playground rules: break the wall, two ways

[Break the wall](https://animanta.github.io/ml-world/?rules) is one small
game under two rule sets, shown side by side. Both use the same
[authored corridor](../packages/world-example/fixtures/breakable.world),
Havok wall and tile, and inspection view as the
[Breakable experiment](playground-breakable.md). The goal in both is to break
the wall so the tile gets through. Each side runs its own session.

- **Turns** advances only when a move is confirmed. Touch the wall before
  crossing. The tile must pass the wall within two confirmed moves.
- **Clock** advances at 60 simulation ticks per second for two seconds. Hold
  **Boost** or **Space** to spend up to 30 boost ticks. Get through before
  time is up.

**Open .world in both** loads one authored board into both sides, so the same
wall can be tried under each policy. The
[reinforced fixture](../packages/world-example/fixtures/reinforced.world)
raises the wall's threshold to 10. The winning inputs then leave that wall
intact on both sides and in the physics view. **Play turns again** and
**Play clock again** restart one side from the selected file.

In the Animanta editor the page opens in place from the board's Rules card.

Run `bun test packages/world-example/test/challenges.test.ts` for the rules
and physics checks. The World review browser script also opens the page and
plays both sides: confirmation, boosting, expiry and the reinforced wall.

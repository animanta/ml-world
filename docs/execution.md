# Working from GitHub issues

Use the [product design](design.md) and [application architecture](world-base.md)
to judge value. [Open issues](https://github.com/animanta/ml-world/issues) hold
scope, acceptance checks, dependencies, claims and evidence. This protocol
changes only when the way we work changes. No shared file or parent issue
needs updating to take the next task.

## Choose work

1. Check the user's scope, live issues, recent commits and the deployed version.
   Look at [ready work](https://github.com/animanta/ml-world/issues?q=is%3Aopen+label%3Aready)
   and outstanding verification. Include new, unlabeled and stale issues.
2. Prefer urgent regressions or data risks (`priority:0`), then core outcomes and
   prerequisites (`priority:1`), other product work (`priority:2`) and experiments
   or refinements (`priority:3`). Break ties by what unlocks the most useful work
   with the least overlap. An occupied high priority never holds up other work.
3. Read the issue, recent comments, assignments and native dependencies. Respect
   active work by others. Claim a concrete outcome. For parallel parts of a broad
   scenario, use independently testable, linked issues. Leave overview issues
   available for context without claiming the entire area.

## Claim one issue

Use a separate checkout per worker. Post a comment with a unique run name,
the intended change, affected areas and an explicit UTC expiration. Use a
two-hour lease by default. The comment ID identifies this claim even when
workers share a GitHub account.

After posting, reread the thread before editing. The earliest active claim
by creation time, then lowest comment ID, wins. A losing worker replies
that it withdrew its own claim and picks another task. Only the winner sets
`in-progress` and clears the previous state. These are cooperative claims.
Labels and shared-account assignments alone cannot establish ownership.

Renew before expiry on long tasks with a progress note citing the claim ID
and new deadline. Recheck ownership before pushing or publishing. If an
expired claim has no renewal, check recent work and preserve any commits.
Post a fresh claim before taking over. A returning worker must yield to
a valid successor. Never clear another worker's claim.

## Finish or switch

- Use one current state label per actionable issue. Preserve unrelated labels.
  Set `ready` when work is available, or `verification` when acceptance checks
  remain after implementation. Close only when the acceptance criteria pass.
- If only part is blocked, complete the independent part or split the work.
  When no work remains on that issue, use `blocked:internal` for a World
  prerequisite or `blocked:external` for an outside change. Link the exact
  dependency using GitHub's blocked-by relation where possible. Record what
  will let work resume, including any required device or permission.
- Record progress, outstanding checks and the release of your claim by ID
  on the issue. Pick another task immediately. Recheck relevant dependencies
  at release milestones or on new evidence. Before declaring the goal blocked,
  review the full backlog and design for independent steps or missing issues.

## Integrate safely

Fetch main and reconcile concurrent changes before the [full check](quality.md#the-gate).
Push the clean, checked commit directly to main. If main advances incompatibly,
integrate and repeat checks. Never force a push. For releases, announce the
candidate commit and version on the owning issue. Check other active releases,
main and the live catalog before activation. If another release is underway,
continue independent work. Reuse a release that includes your change or
rebuild on the latest main with a fresh version. Never replace newer work
with a stale build.

Verify the [published journey](quality.md#product-verification) within the
granted access. Keep private identifiers out of public evidence. Distinguish
local fixtures from production, emulated touch from phone tests, and a
disconnect from permission revocation. Update [product status](roadmap.md)
when a verified workflow changes.

# SF-Manager — Working Rules

## Walking Skeleton Discipline (ADR-006)

This project is built as a walking skeleton, grown one thin end-to-end
slice at a time — not designed exhaustively upfront. Apply this rule
actively, not just as background context:

- Before adding scope, a new entity field, a new use case, or a new
  Value Object, ask: **does the current slice actually need this?** If
  not, note it (in the relevant ADR's "Open questions" or the FR list)
  and defer it — don't design or build it now.
- Value Objects, application-layer use cases, and detailed entity
  behavior are designed **per slice**, in that slice's feature document
  and spec edits — never as a big upfront design pass across the whole
  domain (see ADR-006's addendum).
- If a conversation starts drifting into designing multiple future
  slices at once, say so explicitly and redirect back to the slice
  actually in progress.
- Full architecture context lives in `docs/adr/` (start at
  `docs/adr/INDEX.md`) and `docs/architecture/domain-model-inspections.md`.

### Every domain slice includes its own UI

- A new domain slice includes its **minimal** web UI in the same change.
  Two early slices shipped API-only and needed a later retrofit (ADR-006,
  2026-08-25 addendum). "Minimal" means no more UI than the slice's own
  success criteria require.
- If a slice is about to be planned as API-only, ask whether that is
  deliberate (e.g. a pure backend-to-backend concern) before proceeding.

## Keeping `openspec/specs/` Current

Every task follows the global ODD (Organic Driven Development) workflow;
the older SDD tooling is gone. `openspec/specs/` is the living
specification of what the system does, and ODD work keeps it current.
`openspec/changes/archive/` is the record of the SDD changes; add nothing
there.

At the start of every task that will change code, after the minimal
exploration needed to classify it and before the first write, answer the
deciding question in one line and ask the user to confirm it: **does this
change create or alter behavior that `openspec/specs/` describes, or should
describe?** "Behavior" means what a user or a business rule can observe:
permissions, validations, data, and flows. It does not mean internal
structure. Do not start writing until they answer. If the user already
said whether the specs change (for example "just fix it, no spec change"),
skip the question. Read-only requests (explain, review, investigate) and
trivial one-file fixes such as a typo need no question.

- **Yes:** edit the affected main spec in `openspec/specs/<capability>/spec.md`
  in the same PR as the behavior, in the existing requirement and scenario
  format (scenarios in Given/When/Then, requirements with RFC 2119
  keywords: MUST, SHALL, SHOULD, MAY). A new domain or FR slice adds its
  own capability folder. Name the changed specs in the PR description, and
  in the feature document when there is one.
- **No:** no spec change, for example a bug fix that restores behavior the
  specs already describe, refactors, copy/style/i18n tweaks, test-only or
  tooling changes, dependency bumps, and docs.
- When in doubt, or when the specs are silent on the behavior involved,
  treat it as Yes and say which spec would gain the requirement.
- If the work turns out to alter specified behavior after all, stop and ask
  again before continuing.
- ADR-006 scope discipline (including minimal UI for a domain slice), the
  global ODD tracking rules, and the Git & PR conventions below apply.
  Feature branches use `<change-name>/<NN>-<slug>`.

## Technical Debt and Enhancements Registers

Known debt and optional improvements are tracked in the repo, not only in
memory. These two files are the source of truth:

- `docs/technical-debt.md` (`TD-<n>`): defects, gaps, shortcuts, and
  deferred work that make the system harder to change, operate, or trust.
- `docs/enhancements.md` (`EN-<n>`): optional improvements that nothing
  currently requires, such as non-blocking review suggestions or extra test
  coverage.

Rules:

- When a review or a verification leaves a non-blocking finding that is not
  fixed in the same PR, add it to the matching register in that PR. Do not
  leave it only in a report or in Engram. Before reporting a change
  complete, say which items were added.
- When work resolves an item, move it to the register's Resolved/Done
  section with the change name and PR numbers, in the same PR.
- IDs are stable: never reuse or renumber them. Refer to items by ID in
  commits, PRs, feature documents and specs (for example "TD-14").
- Deferred scope that ADR-006 says to note in an ADR's "Open questions" or
  the FR list still gets a register entry that points there. The register is
  the canonical to-do list; the ADR or FR keeps the design context.
- When choosing what to work on next, read both registers first.
- This repository is public. Security findings (vulnerabilities and
  weaknesses, open or fixed) and details of the maintainer's production
  instance (its domains, server, network, provider accounts and
  configuration, and incidents) are never written in it: not in the
  registers, specs, ADRs, feature documents, README, or commit and PR text.
  They go to the maintainer's private register; here such an item keeps its
  ID with the stub "Security item, tracked privately.", so references to it
  still resolve, and a resolved one loses its change name and PR numbers on
  purpose. Generic deployment instructions, and which providers the project
  chose (ADR-018), may stay public. Ask the user where the private register lives before
  writing to it.
- Picking an item up still follows "Keeping `openspec/specs/` Current" above.

## Git & PR Conventions

Established across the `auth-minimal-skeleton`, `user-management-roles`,
and `community` PR chains — do not re-derive or improvise these:

- **Branch naming**: `<change-name>/<NN>-<slug>` (e.g.
  `community/07-soft-delete-cascade`), one branch per PR in a change's
  chain, branched from `main`.
- **PR title**: `type(scope): PR N/M — short description` (Conventional
  Commits type + scope, e.g. `feat(community): PR 7/11 — soft-delete
cascade + representative Prisma adapter`). No issue-linking (`Closes
#N`), no `type:*`/`status:*` labels, no PR template exists.
- **Chain strategy default**: `stacked-to-main` — each PR in a change's
  chain merges to `main` in order; there is no long-lived feature/tracker
  branch.
- The user-global `branch-pr` skill does **not** apply to this repo (it
  targets a different project's conventions: issue-linking, `type:*`
  labels, `type/description` branch naming, shellcheck). If it
  auto-loads, verify its rules against `.github/` contents (none exist
  here) before following it, and use the conventions above instead.
- Every PR gets an independent fresh-context review (a sub-agent with no
  prior conversation context, not a continuation) before push and before
  merge — confirmed explicitly with the user at each step, not assumed.
  This has repeatedly caught real bugs (DI-bootstrap crashes, error
  misclassification, vacuous concurrency tests) that inline review missed.
  Launch it as the `fresh-reviewer` agent (`.claude/agents/fresh-reviewer.md`:
  Opus, no Edit/Write tools, read-only by instruction, fixed verdict format)
  with the base ref, the head SHA and the intended outcome. When the review
  should run mutation probes, launch it with `isolation: "worktree"` and say
  so in the brief. The worktree starts from `main`, so the agent first checks
  out the head SHA there, then makes and reverts its probes with Bash. A
  fully reverted worktree is removed automatically; if one is left behind,
  a probe was not reverted: the main session inspects and removes it. Every
  review stays on Opus, docs-only changes included.
- **Dependabot exception**: a Dependabot PR that only changes a base-image
  digest within the same tag (for example a new `node:24-bookworm-slim`
  digest) gets a light review, done inline by the main session, instead of
  the fresh-context one. It passes when:
  - every changed line is the `@sha256:` part of a `FROM` or `image:` line,
    with the same image name and tag in every changed file;
  - the version inside the image still matches the tag, checked with
    `docker buildx imagetools inspect` (`NODE_VERSION` 24.x,
    `CADDY_VERSION` v2.x, `PG_VERSION` 18.x);
  - `linux/amd64` and `linux/arm64` are still present;
  - CI is green on the current `main` (ask `@dependabot rebase` if it ran on
    an older one). If Dependabot then closes it as no longer updatable, wait
    for its next run or bump the digest by hand; a manual bump is a normal
    PR (full review, `PR N/M` title).

  Any tag change (patch, minor or major, for example
  `rclone/rclone:1.75.2` to `1.75.3`), and npm or GitHub Actions updates,
  keep the full fresh-context review. Merging still needs the user's
  explicit OK. Dependabot PRs keep their own titles (the `PR N/M` format does
  not apply), and nobody commits to their branches, so `npm run format` does
  not apply either.

- **Formatting**: run `npm run format` before every commit. CI runs
  `npm run format:check` and fails on unformatted files, Markdown included.
  `main` is fully formatted, so `--write` only touches what you changed.
  Formatting-only commits go in `.git-blame-ignore-revs` (full SHA), and
  PRs merge with a merge commit so those SHAs survive.
- **Size exceptions**: a PR over the 400-line budget is acceptable when the
  excess is test fixtures, not logic. Report the code vs test split and
  let the user accept it. Never trim coverage to fit the budget.

## Verifying UI Changes

Any change that touches `apps/web/**` is exercised in a real browser before
it is reported complete. Follow the `verify` skill
(`.claude/skills/verify/SKILL.md`): it covers starting the app, logging in,
the seeded data, and print and translation checks. If a UI change was only
test-verified, say so explicitly.

## Dev Database

- Change rows in the dev database (`sfmanager`) directly only with the
  user's OK, and restore them afterwards. Get their explicit OK before
  attempting `prisma migrate reset`; the `verify` skill has the procedure.
- **Dev-DB pollution**: each `npm run test:integration` run gets its own
  freshly created, uniquely named database and never touches `sfmanager`.
  Running the full integration suite, including concurrently in several
  terminals, is safe and routine.

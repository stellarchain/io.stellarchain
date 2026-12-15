# Contributing

Changes should be understandable from the diff, commit and pull request without
access to the original chat. Humans and AI contributors follow the same standard.
Start with [AGENTS.md](../AGENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## Setup

Use the Node.js major in `.nvmrc` (24), npm and the committed lockfile.

```bash
nvm use
npm ci
npm run dev
```

The app opens at `http://localhost:3000`. Public reads need no API key. Only
licensed registry installation needs the server-side key in `.env.example`.
Do not add credentials to satisfy CI. Read the guides under
`node_modules/next/dist/docs/` before changing Next.js behavior.

## Mainnet page counts

On initial setup or a change to the private counter, run `npm run test:worker`
after the Mainnet build. It uses a local provider stub. Deploy the private
Worker with `npx wrangler deploy --config wrangler.page-counts.jsonc`
before deploying the Mainnet Explorer. The [configuration](../wrangler.page-counts.jsonc)
keeps it off public routes. Only Mainnet binds its Durable Object.
Verify the release by comparing the Explorer's 202 response with the counter's
`page_delivery` status and an increase in the matching Stats.co page total.
If rolling back, restore the prior Explorer version first. Leave the counter
available while accepted counts drain. See [delivery limits](SECURITY.md#public-section-counts).

## One reviewable change

Apply engineering priorities in order: **simple, correct, fast**. Prefer existing
boundaries and the smallest complete design. Establish correctness with relevant
regressions before optimizing, and support performance changes with measurements
from the same workload. Preserve exact chain evidence and explicit coverage
through every simplification or optimization.

1. Inspect the working tree and preserve existing edits. Start a branch from the
   appropriate base when needed: `feat/account-history`, `fix/relay-cursors` or
   `docs/contribution-guide`. Include an issue number when one exists.
2. Describe the problem, expected behavior and acceptance criteria in the issue
   or PR. A direct user request is sufficient context; do not invent an issue.
3. Make one coherent change with appropriate regression coverage. Split unrelated
   cleanup, bulk formatting and dependency upgrades into separate changes.
4. Run checks for the affected scope. Update documentation and the changelog.
5. Inspect `git diff --check`, the full diff and any generated output. Stage
   explicit paths/hunks, then inspect `git diff --cached` before committing.
6. Open a PR when authorized, complete its template and obtain review. Recheck
   after changes to the tested code. Merge only within the granted authorization.

## Commit titles and information

Use [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
with a concrete, imperative description. The title has at most 72 characters
(excluding GitHub's appended PR number on a squash commit), uses lowercase
type/scope, and has no final period. Scope is optional but helpful.

```text
type(scope): describe the observable change
```

| Type | Use |
| --- | --- |
| `feat` | New capability |
| `fix` | Correct behavior |
| `perf` | Performance improvement supported by evidence |
| `refactor` | Internal change preserving behavior |
| `docs` | Documentation |
| `test` | Test changes |
| `build` | Dependencies, compilation or packaging |
| `ci` | GitHub Actions and review automation |
| `style` | Formatting with no behavior change |
| `chore` | Other maintenance |
| `revert` | Revert a named change; explain the reason and affected commit |

Each authored commit includes **Why**, **Changes** and **Validation** paragraphs.
State the result of a command, not merely the command. `Not run` needs a concrete
reason; do not imply that CI passed before observing it. Reference an issue, PR
or originating task when available. Add migration instructions for breaking
changes using both `!` in the title and a `BREAKING CHANGE:` footer.

```text
fix(relay): preserve reconnect cursors

Why:
Clients replayed observed records after a stream reconnect.

Changes:
Forward Last-Event-ID through the existing allowlisted relay.

Validation:
npm test — passed, including the stream reconnect regression.

Refs: #123
```

The example's issue and result are illustrative; replace them with real evidence.
Commit author identity must be accurate. Add `Co-authored-by` only for real
contributors with the correct identity; never invent an AI email address.

Optional repository-local template setup:

```bash
git config --local commit.template .github/commit-template.txt
```

This changes only this clone. There are no automatically installed Git hooks.
The template is a writing aid; validate the final saved message explicitly:

```bash
node scripts/check-change.mjs --commit-file /path/to/message.txt
```

Avoid `git commit -m "updates"`. Do not rewrite shared history, force-push, amend
someone else's commit or sign using another person's identity. Coordinate any
necessary rewrite with affected contributors first.

## Pull requests and review

The PR title follows the commit title standard. Complete every template section:
Why, Changes, Validation, Risks and rollback, Changelog, and AI assistance.
Include a concrete before/after example when it explains the behavior. Add
screenshots for visual changes, with responsive and keyboard findings where relevant.
Explain data coverage, compatibility, security and migration implications when affected.

Validation evidence includes the command, result/exit status, date, environment
and tested commit SHA. For a dirty checkout, identify the relevant changed files
or artifact digest; HEAD alone does not identify the tested snapshot. Report
skips, unavailable providers, failures and limits explicitly. Long evidence can
live in a tracked report linked from the PR.

Material AI assistance belongs in the AI assistance section: describe the tool
and its role, plus the contributor's review and verification. `None; authored and
reviewed directly by the contributor` is valid. Private chats, prompts and hidden
reasoning are not required. AI output receives the same correctness and license
review as any other contribution.

The `PR standards / Review metadata` check validates the title, populated
sections, breaking-change note and changelog declaration against changed paths.
It checks structure; reviewers assess truth and completeness. It reruns on
title/body edits and reads current GitHub metadata, with read-only permissions.
Drafts use the same check; an incomplete draft may fail until ready.

To validate an existing PR locally with an authenticated GitHub CLI:

```bash
gh pr view 123 --json title,body,files > /tmp/stellarchain-pr.json
node scripts/check-change.mjs --pr-file /tmp/stellarchain-pr.json
```

Supply the complete changed-file list. GitHub's API limit is 3,000 files; split
larger work. Reviewers should inspect correctness and test sensitivity, exact
amounts/identity, error states, licenses, secret exposure and rollback as relevant.
Workflow, dependency, relay and decompiler changes need particular care.

Prefer **squash merge** with the reviewed PR title and full description so the
main-branch commit retains its reason and evidence. Branch commits should also
be informative; bot-authored dependency commits retain the bot's native body.
GitHub enforces PR metadata, not every intermediate branch commit. Do not squash
multiple independent tasks into a single PR. Preserve the PR link in history.
See [repository settings](../.github/MAINTAINERS.md) for required checks and merge setup.

## Validation

```bash
npm run test:workflow
npm run lint
npm test
npm run typecheck
npm run build
```

`typecheck` generates Next.js route types before running TypeScript. `build`
checks the committed decompiler's source digest, binary hash and byte size before
building Next.js. CI runs workflow, lint, unit and type checks on a clean npm
installation. After Quality passes, the browser job installs the locked
dependencies, builds production once and runs the desktop and mobile
regressions through the provider outage harness. Locally, to run with normal
networking after a build, run `npm start` in one terminal and these in another:

```bash
npx playwright install chrome
npm run test:e2e
```

`playwright.config.ts` expects an already running server; use
`PLAYWRIGHT_BASE_URL` only for a deliberately selected test environment.
After the same build, run the provider outage check separately with Node 24.5
or newer.

```bash
npm run test:e2e:outage
```

This command starts a fresh app on loopback port 3042. Set
`PLAYWRIGHT_OUTAGE_PORT` to select another free port. It denies outbound HTTP(S)
for the app, browser and Playwright API clients through a local proxy. The
localhost and 127.0.0.1 bypass is scoped to this run. The outage proof exercises
the real relays, API requests and browser workers. Keep live checks separate
from the outage run.

Use isolated fixtures for ordinary browser tests. The activity row journeys
use the scoped fixture in the default suite. The corresponding read-only Orion
checks carry `@live` and require opt-in against a running app.

```bash
PLAYWRIGHT_LIVE_ORION=1 npm run test:e2e -- tests/e2e/activity-rows.spec.ts --grep @live
```

Record fixture, outage and live provider results separately with their
environment and scope.

Journeys answer the browser's reads with fixtures, so `playwright.config.ts`
sends the `explorer-reads=browser` cookie: record pages then arrive without the
record the server would read for them. `tests/outage/seeded-records.spec.ts`
checks pages that arrive with their record. It runs only in the outage run of a
Mainnet build, where the server answers the closed records recorded in
`tests/fixtures/wire/` and nothing else.

These checks also run in CI:

```bash
npm run check:tokens    # the generated kit theme matches its source
npm run check:budget    # each route's first-load JavaScript, after a build
npm run build:cloudflare && npm run test:worker   # the built Worker, served by workerd
```

`check:budget` serves the production build with outbound requests refused and
fails when a route exceeds `scripts/route-budget.json`; record a deliberate
change with `npm run check:budget -- --update` and explain it in the PR. The
budgets were recorded on macOS with 3% headroom. `test:worker` refuses to run
without a Cloudflare build and contacts nothing outside the machine.

`npm run fixtures:wire` re-records `tests/fixtures/wire/` from Mainnet with
read-only GETs (name samples to re-read only those); never edit a recording by
hand. `npm run test:wire:live` checks whole live responses: exit 1 names the
families whose shape changed, and exit 75 means Orion could not be read. A
scheduled workflow (`.github/workflows/wire-live.yml`) runs it daily.
`npm test` checks the digest manifest for `tests/fixtures/decompiler/` before
running unit tests. Required inputs and generated-source expectations belong in
that committed fixture set; ignored research directories are not prerequisites.
See its README for the deliberate capture command and provenance limits.

For dependency changes also run `npm audit --omit=dev`; assess findings rather
than using `npm audit fix --force`. Never edit the lockfile by hand.

For Rust/decompiler changes, run the tests for each changed crate, for example:

```bash
cargo test --locked --manifest-path tools/stellar-wasm-lifter/Cargo.toml
cargo test --locked --manifest-path tools/soroban-auditor/Cargo.toml
```

For the shipped engine, follow the pinned builder recipe in
[Contract decompilation](CONTRACT-DECOMPILATION.md#build-and-upkeep), then
run `node scripts/build-decompiler.mjs --check`.
Use the runbook's [roundtrip and host evidence](CONTRACT-DECOMPILATION.md#roundtrip-and-host-evidence)
section for relevant local replays. Record the exact input and output hashes
and method coverage. CI runs the locked auditor and lifter suites, including the
frozen roundtrip checks. Specialized host and conformance replays remain a
scope-specific contributor requirement.
Include new hash-named engines, manifest and license notices with source changes.
Retain existing immutable engines that open app versions may still reference.

For documentation-only changes, inspect links and examples and run
`npm run test:workflow`. The workflow check resolves relative engineering
links against the Git index and checks the shipped preview requirements.
Link to tracked references from engineering guides. Keep optional historical
replays and screenshots in the local research archive. Full application
tests need not be rerun locally when their inputs are unchanged. CI still
runs the baseline suite.

## Changelog and releases

[CHANGELOG.md](CHANGELOG.md) follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Write human-readable
entries under `Unreleased`, using Added, Changed, Deprecated, Removed, Fixed or
Security. Describe the effect and relevant limits; link the issue or PR when known.
Never invent historical releases from package versions or local work.

Every PR declares `Updated: <what changed>` or `Not needed: <specific reason>`.
Features, fixes, performance improvements and breaking changes require an actual
`CHANGELOG.md` diff. Other internal work may explain an exemption; all work remains
tracked through Git and the PR. CI verifies the file changed, not the quality of
the entry. Review the actual note; touching the file alone is insufficient.

When a release is authorized, verify a clean `main` at the release commit, move
reviewed Unreleased entries into a versioned section with the UTC release date,
and update package version/lockfile together if needed. Use Semantic Versioning
for releases, explaining compatibility changes explicitly while the project is
pre-1.0. Keep older entries intact and create a new Unreleased section.
Run the release checks, then create an annotated `vX.Y.Z` tag and GitHub release
from that exact commit with those notes. Do not tag, publish or deploy as an
automatic side effect of a routine change. Reverts get their own explanatory
PR and changelog note; never erase an already published release's history.

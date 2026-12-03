# GitHub repository setup

Files in this repository define workflows and review conventions. They do not
activate GitHub account settings, branch protection, private reporting or ownership
rules. A repository administrator should complete the setup below after these
changes are pushed and the workflow check names have appeared.

## Main branch and merge policy

- Keep `main` as the default branch. Require pull requests for changes to it.
- Allow squash merges; set the default squash message to **Pull request title and
  description**. Disable merge-commit and rebase merging if squash is the chosen
  project policy. Enable automatic deletion of merged branches.
- Require at least one independent approval and resolved review conversations.
  Dismiss stale approvals after new commits and require approval of the most
  recent reviewable push. Authors cannot supply their own independent approval.
- Require these checks, using their GitHub-displayed job names after a run:
  `CI / Quality`, `CI / Browser regressions`, `CI / Rust regressions`, and
  `PR standards / Review metadata`.
  Require an up-to-date branch. Keep workflow names stable or update the rules
  before renaming them. Metadata checks run on body/title edits as well as pushes.
- Require linear history. Block branch deletion and force pushes. Apply the
  rules to administrators where practical; record the reason for an emergency bypass.

Use a branch ruleset or branch protection as available for this repository's plan
and visibility. Review who can bypass it. These workflows support normal PR
merges; add and validate `merge_group` handling before enabling a merge queue.

GitHub's actual settings control squash messages and required review. The
repository validator cannot force a particular merge method or make an admin's
bypass impossible. Inspect the final squash message before merging.

## Ownership

Add `.github/CODEOWNERS` only after identifying real users or teams with access.
At minimum, assign review for `.github/`, `AGENTS.md`, the review validator,
dependency manifests, the Orion relay, and `tools/`/`public/decompiler/` to the
appropriate maintainers. Then enable required code-owner review. No owner names
are guessed here. Keep an independent reviewer available for owner-authored changes.

## Actions and dependencies

- Keep default workflow token permissions read-only. These workflows declare
  `contents: read`; only the metadata job also needs `pull-requests: read`.
- Permit the pinned official actions used here. Restrict unneeded third-party
  actions and require approval of workflows from outside contributors as appropriate.
- Do not add repository secrets to baseline CI. Do not use `pull_request_target`
  to build or execute a contributor's code. PR text is data, never a shell script.
- Action references are pinned to full commit SHAs with readable version comments.
  Review Dependabot's SHA updates and permissions along with release notes.
- Enable Dependabot alerts and security updates. `.github/dependabot.yml` schedules
  npm and Actions update PRs; it does not enable all account-level security features
  and does not auto-merge. Complete the required review-template sections in bot PRs
  before merging; bots do not bypass metadata checks. Rust/upstream adapted-code
  updates require manual review.
- CI uses Node 24 from `.nvmrc`, Ubuntu 24.04 and `npm ci`. The Rust job runs the
  auditor and lifter tests, including frozen roundtrips, with locked dependencies
  on toolchain 1.97.1. See the [contributing guide](../docs/CONTRIBUTING.md) for
  the host and conformance checks required when those sources change.

After Quality passes, the browser job checks the shipped engine, builds the
production app and installs the configured Chrome channel. Playwright starts a
fresh server and runs both viewport profiles with provider access blocked. On
failure, CI retains traces, reports and the combined Playwright and Next.js
error transcript for seven days. Review artifacts before sharing them outside
the repository.

## Security and releases

Enable private vulnerability reporting so the link in the
[security policy](../docs/SECURITY.md) works. Enable secret scanning, push
protection and dependency review where the repository's plan supports them.
Confirm alert recipients.

Releases are deliberate maintainer actions using the checklist in
[the contributing guide](../docs/CONTRIBUTING.md). Match the reviewed commit,
version, dated changelog, annotated tag and GitHub release. Any deployment
pipeline should have its own explicit authorization and environment controls.
Baseline CI runs checks only.

## References

- [GitHub secure workflow guidance](https://docs.github.com/en/actions/reference/security/secure-use)
- [Squash merge configuration](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/configuring-commit-squashing-for-pull-requests)
- [Protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

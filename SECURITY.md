# Security

Security-sensitive areas include upstream relay destinations, browser/server
boundaries, dependency and GitHub Actions permissions, exact chain evidence and
the decompiler's handling of untrusted WASM. The explorer is read-only; a task
that adds signing or submission changes its trust model and needs explicit review.

## Report a vulnerability

Do not put exploit instructions, secrets or private data in a public issue.
Use the repository's **Security → Report a vulnerability** option when private
vulnerability reporting is enabled:

https://github.com/stellarchain/io.stellarchain.codex/security/advisories/new

If the option is unavailable, ask a maintainer through an existing private
contact channel to arrange secure reporting. This repository does not publish
an unverified security email address or promise a response time.

Include the affected commit/version, impact, prerequisites, safe reproduction,
expected/actual behavior and any proposed fix. Use test data and redact secrets.
Do not test by writing to Mainnet, accessing other users' data or exhausting a
public service. Coordinate disclosure with maintainers before publishing details.

## Maintenance

The default maintenance target is current `main`; no supported historical release
matrix is currently declared. Maintainers assess dependency alerts, propose a
minimal reviewed fix and describe affected versions when publishing an advisory.
Do not apply automated dependency fixes with `--force` or assume that a passing
audit establishes application security.

Keep `.env.local` and credentials out of commits, PRs and logs. If a credential
is exposed, revoke/rotate it with the owner and follow up on history/log cleanup;
deleting the latest line alone is insufficient. Preserve licenses and provenance
when importing code, registry blocks, fixtures or generated assets.

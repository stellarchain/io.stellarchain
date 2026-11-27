# Frozen decompiler regression inputs

These test-only files are the saved inputs, generated-source expectations,
rebuilt WASM export checks and historical records used by the default Node suite
and lifter regressions. They are never production data fallbacks. The manifest
records relative research paths, byte counts, stored digests and source digests.
Copying a record does not create a new host-conformance result.

Production inputs came from existing saved Orion Mainnet observations;
purpose-built regression WASMs are synthetic fixtures. SDK examples retain the
provenance and license in [stellar-examples](../stellar-examples/provenance.json).
Generated Rust remains experimental reconstruction, with the existing
[third-party notices](../../../public/decompiler/THIRD-PARTY-NOTICES.txt).
Two historical JSON records retain only asserted fields, excluding build logs
and local machine paths; `sourceSha256` pins their complete original records.

`npm test` verifies every frozen digest. The default tests need neither ignored
research folders nor a live provider. Larger build/host research replays remain
separate contributor checks. To deliberately recapture the manifest's file set:

```sh
node scripts/check-decompiler-fixtures.mjs --capture docs/decompilation-roundtrip
```

Review the byte/source and manifest diffs with the generating source change.
Do not regenerate expectations merely to make a failing regression pass.

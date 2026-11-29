//! Read the exact WASM pair named by a saved SDK build before scenario execution.
use serde_json::Value;
use soroban_sdk::{testutils::EnvTestConfig, Bytes, Env};
use std::{
    fmt::Write,
    fs,
    path::{Path, PathBuf},
};

pub(super) const INITIAL_EVIDENCE: &str = "sdk-improvements-2026-11-07";

pub(super) fn archived_evidence(evidence: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/decompilation-roundtrip")
        .join(evidence)
}

pub(super) struct WasmPair {
    original: Vec<u8>,
    rebuilt: Vec<u8>,
}

impl WasmPair {
    pub(super) fn bytes(&self, rebuilt: bool) -> &[u8] {
        if rebuilt {
            &self.rebuilt
        } else {
            &self.original
        }
    }
}

fn read_receipt(path: &Path) -> Value {
    let bytes = fs::read(path)
        .unwrap_or_else(|error| panic!("Read SDK build receipt {}: {error}", path.display()));
    serde_json::from_slice(&bytes)
        .unwrap_or_else(|error| panic!("Parse SDK build receipt {}: {error}", path.display()))
}

fn select<'a>(rows: &'a [Value], key: &str, identity: &str) -> &'a Value {
    let mut matches = rows.iter().filter(|row| row[key] == identity);
    let row = matches
        .next()
        .unwrap_or_else(|| panic!("Missing SDK build receipt for {identity}"));
    assert!(
        matches.next().is_none(),
        "Duplicate SDK build receipts for {identity}"
    );
    row
}

fn is_digest(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn verified_wasm(env: &Env, path: &Path, expected: &str) -> Vec<u8> {
    assert!(
        is_digest(expected),
        "Invalid SDK WASM digest: {}",
        path.display()
    );
    let bytes =
        fs::read(path).unwrap_or_else(|error| panic!("Read SDK WASM {}: {error}", path.display()));
    let mut actual = String::with_capacity(64);
    for byte in env
        .crypto()
        .sha256(&Bytes::from_slice(env, &bytes))
        .to_array()
    {
        write!(actual, "{byte:02x}").unwrap();
    }
    assert_eq!(
        actual,
        expected,
        "SDK WASM digest mismatch: {}",
        path.display()
    );
    bytes
}

fn verify_pair(root: &Path, original: &str, rebuilt_path: &str, rebuilt: &str) -> WasmPair {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    WasmPair {
        original: verified_wasm(&env, &root.join("original.wasm"), original),
        rebuilt: verified_wasm(&env, &root.join(rebuilt_path), rebuilt),
    }
}

pub(super) fn regression_pair(root: &Path, name: &str) -> WasmPair {
    RegressionBuilds::read(root).pair(name)
}

pub(super) struct RegressionBuilds {
    regressions: PathBuf,
    receipt: Value,
}

impl RegressionBuilds {
    pub(super) fn read(root: &Path) -> Self {
        let regressions = root.join("regressions");
        let receipt = read_receipt(&regressions.join("results.json"));
        assert!(
            receipt["results"].is_array(),
            "SDK regression receipt has a results list"
        );
        Self {
            regressions,
            receipt,
        }
    }

    pub(super) fn pair(&self, name: &str) -> WasmPair {
        let build = select(self.receipt["results"].as_array().unwrap(), "name", name);
        assert_eq!(
            build["unchangedSource"], true,
            "SDK regression source was not verified: {name}"
        );
        verify_pair(
            &self.regressions.join(name),
            build["inputSha256"]
                .as_str()
                .expect("Missing SDK original WASM digest"),
            "rebuilt.wasm",
            build["rebuiltSha256"]
                .as_str()
                .expect("Missing SDK rebuilt WASM digest"),
        )
    }
}

pub(super) struct Top100Builds<'a> {
    root: &'a Path,
    receipt: Value,
}

impl<'a> Top100Builds<'a> {
    pub(super) fn read(root: &'a Path) -> Self {
        let receipt = read_receipt(&root.join("top100/results.json"));
        let rows = receipt["programs"]
            .as_array()
            .expect("Top-100 SDK receipt has a program list");
        if let Some(count) = receipt.pointer("/summary/uniquePrograms") {
            assert_eq!(
                count.as_u64(),
                Some(rows.len() as u64),
                "Incomplete top-100 SDK receipt"
            );
        }
        Self { root, receipt }
    }

    pub(super) fn pair(&self, hash: &str) -> WasmPair {
        assert!(is_digest(hash), "Invalid top-100 SDK program digest");
        let program = select(self.receipt["programs"].as_array().unwrap(), "hash", hash);
        assert!(
            program.get("originalError").is_none(),
            "Archived SDK original failed validation: {hash}"
        );
        let build = &program["sdkBuild"];
        let source = build["sourceSha256"].as_str().unwrap_or_default();
        assert!(
            build["exitCode"] == 0
                && build["validWasm"] == true
                && build["sourceUntouched"] == true
                && is_digest(source)
                && program
                    .pointer("/decompilation/sdk/sourceSha256")
                    .and_then(Value::as_str)
                    == Some(source),
            "Missing or inconsistent top-100 SDK build: {hash}",
        );
        verify_pair(
            &self.root.join("top100/programs").join(hash),
            hash,
            "sdk/rebuilt.wasm",
            build["rebuiltSha256"]
                .as_str()
                .expect("Missing SDK rebuilt WASM digest"),
        )
    }
}

#[test]
fn top100_pair_keeps_the_verified_bytes_and_rejects_changed_or_ambiguous_inputs() {
    use std::{
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    };

    struct Cleanup(PathBuf);
    impl Drop for Cleanup {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = Cleanup(std::env::temp_dir().join(format!(
        "stellarchain-sdk-pair-{}-{now}",
        std::process::id()
    )));
    fs::create_dir(&root.0).unwrap();
    let original = [0, 97, 115, 109, 1, 0, 0, 0];
    let rebuilt = [original.as_slice(), &[0, 2, 1, 120]].concat();
    let hash = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";
    let rebuilt_sha = "c50e86a2eac362a08107aabb3dfcba703070886e64810653a07b57c6da6a1307";
    let program = root.0.join("top100/programs").join(hash);
    fs::create_dir_all(program.join("sdk")).unwrap();
    fs::write(program.join("original.wasm"), original).unwrap();
    let rebuilt_path = program.join("sdk/rebuilt.wasm");
    fs::write(&rebuilt_path, &rebuilt).unwrap();
    let receipt_path = root.0.join("top100/results.json");
    let record = serde_json::json!({
        "hash":hash, "decompilation":{"sdk":{"sourceSha256":hash}},
        "sdkBuild":{"exitCode":0,"validWasm":true,"sourceUntouched":true,"sourceSha256":hash,"rebuiltSha256":rebuilt_sha}
    });
    let write_receipt = |programs: Vec<Value>| {
        fs::write(
            &receipt_path,
            serde_json::json!({"programs":programs}).to_string(),
        )
        .unwrap();
    };
    write_receipt(vec![record.clone()]);
    let builds = Top100Builds::read(&root.0);
    let pair = builds.pair(hash);
    assert_eq!(pair.bytes(false), original);
    assert_eq!(pair.bytes(true), rebuilt);

    fs::write(&rebuilt_path, original).unwrap();
    assert!(std::panic::catch_unwind(|| builds.pair(hash)).is_err());
    assert_eq!(pair.bytes(true), rebuilt);
    fs::write(&rebuilt_path, rebuilt).unwrap();

    write_receipt(vec![record.clone(), record.clone()]);
    assert!(std::panic::catch_unwind(|| Top100Builds::read(&root.0).pair(hash)).is_err());
    let mut conflicting = record;
    conflicting["sdkBuild"]["sourceSha256"] = Value::String(rebuilt_sha.to_owned());
    write_receipt(vec![conflicting]);
    assert!(std::panic::catch_unwind(|| Top100Builds::read(&root.0).pair(hash)).is_err());
}

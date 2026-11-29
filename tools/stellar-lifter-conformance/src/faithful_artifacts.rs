//! Admit each faithful host input through the producer receipt that names it.
use super::sdk_artifacts::{archived_evidence, read_receipt, select, WasmPair};
use serde_json::Value;
use std::path::Path;

fn checked_pair(build: &Value, original: &Path, rebuilt: &Path) -> WasmPair {
    WasmPair::read_verified(
        original,
        build["inputSha256"]
            .as_str()
            .expect("Missing original digest in host build receipt"),
        rebuilt,
        build["rebuiltSha256"]
            .as_str()
            .expect("Missing rebuild digest in host build receipt"),
    )
}

fn archived_amm_probe(input: &Path, rebuilt: &Path) -> WasmPair {
    let manifest: Value = serde_json::from_str(include_str!(
        "../../../tests/fixtures/decompiler/manifest.json"
    ))
    .expect("Valid decompiler fixture manifest");
    assert_eq!(
        manifest["formatVersion"], 1,
        "Decompiler fixture manifest format"
    );
    let files = manifest["files"]
        .as_array()
        .expect("Decompiler fixture files");
    let pinned = select(files, "path", "2026-11-07/amm-swap/original.wasm");
    let digest = pinned["sha256"]
        .as_str()
        .expect("Archived AMM original digest");
    WasmPair::read_rebuilt_probe(input, digest, rebuilt)
}

pub(super) fn sample_pair(
    inputs: Option<&Path>,
    artifacts: &Path,
    label: &str,
    amm_override: Option<&Path>,
) -> WasmPair {
    let default_inputs = archived_evidence("2026-11-07");
    let input = inputs.unwrap_or(&default_inputs).join(label);
    if let Some(path) = amm_override.filter(|_| label == "amm-swap") {
        return if inputs.is_some() {
            WasmPair::read_probe(&input, path)
        } else {
            archived_amm_probe(&input, path)
        };
    }
    let original = input.join("original.wasm");
    let rebuilt = artifacts.join(label).join("rebuilt.wasm");
    let report = artifacts.join("results.json");
    if report
        .try_exists()
        .unwrap_or_else(|error| panic!("Inspect host build receipt {}: {error}", report.display()))
    {
        let receipt = read_receipt(&report);
        // The official examples and the SDK assessment share a directory.
        let examples_receipt = receipt.get("samples").is_none()
            && receipt["sourceCommit"].is_string()
            && receipt["results"].is_array();
        if !examples_receipt {
            let samples = receipt["samples"]
                .as_array()
                .expect("Faithful host build receipt has a samples list");
            let build = select(samples, "label", label);
            assert!(
                build["compileExit"] == 0
                    && build["sourceUntouched"] == true
                    && build["validWasm"] == true,
                "Missing or invalid faithful build: {label}",
            );
            return checked_pair(build, &original, &rebuilt);
        }
    }
    let receipt = read_receipt(&artifacts.join("real-contract-assessment.json"));
    let samples = receipt["results"]
        .as_array()
        .expect("SDK assessment build receipt has a results list");
    let build = select(samples, "name", label);
    assert!(
        matches!(
            build["status"].as_str(),
            Some("compiled" | "partial-compiled")
        ),
        "Missing or invalid SDK assessment build: {label}",
    );
    checked_pair(build, &original, &rebuilt)
}

pub(super) fn fixture_pair(artifacts: &Path, folder: &str, rebuilt_file: &str) -> WasmPair {
    let fixtures = artifacts.join("fixtures");
    let receipt = read_receipt(&fixtures.join("build-results.json"));
    let rows = receipt["fixtures"]
        .as_array()
        .expect("Lifter fixture build receipt has a fixtures list");
    let build = select(rows, "folder", folder);
    let fixture = fixtures.join(folder);
    checked_pair(
        build,
        &fixture.join("original.wasm"),
        &fixture.join(rebuilt_file),
    )
}

#[test]
fn faithful_receipt_takes_precedence_over_a_colocated_assessment() {
    use serde_json::json;
    use std::{
        fs,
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
        "stellarchain-faithful-pair-{}-{now}",
        std::process::id()
    )));
    let inputs = root.0.join("inputs");
    let artifacts = root.0.join("artifacts");
    fs::create_dir_all(inputs.join("yeet")).unwrap();
    fs::create_dir_all(artifacts.join("yeet")).unwrap();
    let original = b"\0asm\x01\0\0\0";
    let rebuilt = b"\0asm\x01\0\0\0\0\x02\x01x";
    let input_sha = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";
    let rebuilt_sha = "c50e86a2eac362a08107aabb3dfcba703070886e64810653a07b57c6da6a1307";
    fs::write(inputs.join("yeet/original.wasm"), original).unwrap();
    fs::write(artifacts.join("yeet/rebuilt.wasm"), rebuilt).unwrap();
    fs::write(
        artifacts.join("real-contract-assessment.json"),
        json!({"results":[{"name":"yeet","status":"partial-compiled","inputSha256":input_sha,"rebuiltSha256":rebuilt_sha}]}).to_string(),
    )
    .unwrap();

    let receipt = artifacts.join("results.json");
    fs::write(
        &receipt,
        json!({"sourceCommit":"example","results":[]}).to_string(),
    )
    .unwrap();
    let pair = sample_pair(Some(&inputs), &artifacts, "yeet", None);
    assert_eq!(pair.bytes(false), original);
    assert_eq!(pair.bytes(true), rebuilt);
    fs::write(
        receipt,
        json!({"samples":[{"label":"yeet","compileExit":0,"sourceUntouched":true,"validWasm":true,"inputSha256":input_sha,"rebuiltSha256":input_sha}]}).to_string(),
    )
    .unwrap();
    assert!(
        std::panic::catch_unwind(|| sample_pair(Some(&inputs), &artifacts, "yeet", None)).is_err()
    );
}

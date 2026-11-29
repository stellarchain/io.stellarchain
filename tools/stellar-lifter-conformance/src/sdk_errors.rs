//! The actual original/recompiled WASM must produce the same contract errors.
//! Named variants, ambiguous names and missing names all preserve the u32 ABI.
use soroban_sdk::{
    testutils::EnvTestConfig,
    xdr::{HostFunction, InvokeContractArgs, ScErrorType},
    Bytes, Env,
};
use std::{fmt::Write, path::Path};

#[test]
fn named_failures_keep_exact_contract_codes_in_the_official_host() {
    let root = std::env::var_os("STELLAR_SDK_ERROR_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-named-errors-2026-11-12")
        });
    compare_named_failures(&root);
}

fn compare_named_failures(root: &Path) {
    let receipt: serde_json::Value = serde_json::from_slice(
        &std::fs::read(root.join("regressions/results.json"))
            .expect("Read named-error build receipt"),
    )
    .expect("Parse named-error build receipt");
    let mut samples = receipt["results"]
        .as_array()
        .expect("Named-error build receipt has a results list")
        .iter()
        .filter(|sample| sample["name"] == "error_codes");
    let sample = samples.next().expect("Missing named-error build receipt");
    assert!(
        samples.next().is_none(),
        "Duplicate named-error build receipts"
    );
    assert_eq!(
        sample["unchangedSource"], true,
        "Named-error build receipt did not verify its source"
    );

    let verification = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    let wasm = [
        ("original.wasm", "inputSha256"),
        ("rebuilt.wasm", "rebuiltSha256"),
    ]
    .map(|(file, field)| {
        let path = root.join("regressions/error_codes").join(file);
        let bytes = std::fs::read(&path)
            .unwrap_or_else(|error| panic!("Read named-error WASM {}: {error}", path.display()));
        let expected = sample[field]
            .as_str()
            .expect("Missing named-error WASM digest");
        let digest = verification
            .crypto()
            .sha256(&Bytes::from_slice(&verification, &bytes))
            .to_array();
        let mut actual = String::with_capacity(64);
        for byte in digest {
            write!(actual, "{byte:02x}").unwrap();
        }
        assert_eq!(
            actual,
            expected,
            "Named-error WASM digest mismatch: {}",
            path.display()
        );
        bytes
    });

    let mut observed = std::vec![];
    for (rebuilt, bytes) in [false, true].into_iter().zip(&wasm) {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
            ..Default::default()
        });
        let id = env.register(bytes.as_slice(), ());
        let mut rows = std::vec![];
        for (method, code) in [
            ("reject_zero", 0),
            ("reject_named", 7),
            ("reject_ambiguous", 8),
            ("reject_unknown", 9),
            ("reject_maximum", u32::MAX),
        ] {
            env.cost_estimate().budget().reset_default();
            let error = env
                .host()
                .invoke_function(HostFunction::InvokeContract(InvokeContractArgs {
                    contract_address: (&id).into(),
                    function_name: method.try_into().unwrap(),
                    args: Default::default(),
                }))
                .expect_err("Every fixture method must fail")
                .error;
            assert!(
                error.is_type(ScErrorType::Contract),
                "{method} rebuilt={rebuilt}"
            );
            assert_eq!(error.get_code(), code, "{method} rebuilt={rebuilt}");
            // The host's Debug representation prints the high u32 bit signed.
            // Check the actual type/code fields rather than parsing that text.
            let result = serde_json::json!({"type":"contract","code":error.get_code(),"debug":format!("{error:?}")});
            rows.push(serde_json::json!({"method":method,"code":code,"result":result}));
        }
        observed.push(rows);
    }
    assert_eq!(observed[0], observed[1]);
    std::fs::write(root.join("error-code-host-results.json"), serde_json::to_vec_pretty(&serde_json::json!({"pairedCases":observed[0].len(),"original":observed[0],"rebuilt":observed[1]})).unwrap()).unwrap();
}

#[test]
fn named_error_comparison_rejects_stale_wasm_without_replacing_evidence() {
    use std::{
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    };
    struct Cleanup(PathBuf);
    impl Drop for Cleanup {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!(
        "stellarchain-named-errors-{}-{now}",
        std::process::id()
    ));
    std::fs::create_dir(&root).unwrap();
    let _cleanup = Cleanup(root.clone());
    let folder = root.join("regressions/error_codes");
    std::fs::create_dir_all(&folder).unwrap();

    let original: &[u8] = include_bytes!(
        "../../../tests/fixtures/decompiler/sdk-tail-returns-2026-11-12/regressions/error_codes/original.wasm"
    );
    // The synthetic build adds only an inert custom section.
    let rebuilt = [original, &[0, 2, 1, 120]].concat();
    std::fs::write(folder.join("original.wasm"), original).unwrap();
    std::fs::write(folder.join("rebuilt.wasm"), &rebuilt).unwrap();
    std::fs::write(
        root.join("regressions/results.json"),
        serde_json::json!({
            "results": [{
                "name": "error_codes",
                "inputSha256": "d409146065cbef2d3b9b1c82ab4043275fe1086d39f539685ef72d7ea7a39916",
                "rebuiltSha256": "4d65d1d90754a989733712950194d1924dcbe73f11215f55002980bd9eea3115",
                "unchangedSource": true
            }]
        })
        .to_string(),
    )
    .unwrap();
    compare_named_failures(&root);
    let report = root.join("error-code-host-results.json");
    let prior = std::fs::read(&report).unwrap();

    for (file, stale, verified) in [
        ("rebuilt.wasm", original, rebuilt.as_slice()),
        ("original.wasm", rebuilt.as_slice(), original),
    ] {
        std::fs::write(folder.join(file), stale).unwrap();
        assert!(
            std::panic::catch_unwind(|| compare_named_failures(&root)).is_err(),
            "The host comparison accepted changed {file}"
        );
        assert_eq!(std::fs::read(&report).unwrap(), prior);
        std::fs::write(folder.join(file), verified).unwrap();
    }
}

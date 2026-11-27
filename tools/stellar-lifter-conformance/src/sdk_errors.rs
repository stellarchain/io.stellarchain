//! The actual original/recompiled WASM must produce the same contract errors.
//! Named variants, ambiguous names and missing names all preserve the u32 ABI.
use soroban_sdk::{
    testutils::EnvTestConfig,
    xdr::{HostFunction, InvokeContractArgs, ScErrorType},
    Env,
};

#[test]
fn named_failures_keep_exact_contract_codes_in_the_official_host() {
    let root = std::env::var_os("STELLAR_SDK_ERROR_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-named-errors-2026-11-12")
        });
    let mut observed = std::vec![];
    for rebuilt in [false, true] {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
            ..Default::default()
        });
        let path = root.join("regressions/error_codes").join(if rebuilt {
            "rebuilt.wasm"
        } else {
            "original.wasm"
        });
        let bytes = std::fs::read(path).unwrap();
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

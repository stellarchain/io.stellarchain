//! Original official SDK 28 WASM vs the exact reconstructed SDK source rebuilt
//! by `scripts/check-sdk-roundtrip.mjs`. Execution is local; no network writes.
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig,
    },
    xdr::ScVal,
    Address, Env, Error, IntoVal, Symbol, TryFromVal, Val, Vec,
};

fn sc(env: &Env, value: Val) -> Value {
    serde_json::to_value(ScVal::try_from_val(env, &value).unwrap()).unwrap()
}

fn run(sample: &str, rebuilt: bool, scenario: &str) -> Value {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let file = if rebuilt {
        std::env::var_os("STELLAR_SDK_EXAMPLE_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| root.join("docs/decompilation-roundtrip/sdk"))
            .join(sample)
            .join("rebuilt.wasm")
    } else {
        root.join("tests/fixtures/stellar-examples")
            .join(sample)
            .join("original.wasm")
    };
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let user = Address::generate(&env);
    let deployer = env.deployer().with_address(admin, [0; 32]);
    let bytes = std::fs::read(file).unwrap();
    let hash = env
        .deployer()
        .upload_contract_wasm(soroban_sdk::Bytes::from_slice(&env, &bytes));
    env.cost_estimate().budget().reset_default();
    let id = deployer.deploy_contract(soroban_sdk::ContractExecutable::Wasm(hash), ());
    let setup_auth = env.to_snapshot().auth.0.len();
    if scenario == "denied" {
        env.set_auths(&[]);
    } else {
        env.mock_all_auths();
    }
    let key = Symbol::new(&env, "COUNTER");
    if scenario == "overflow" || scenario == "large" || scenario == "invalid-type" {
        env.as_contract(&id, || {
            let value: Val = match scenario {
                "overflow" => u32::MAX.into_val(&env),
                "large" => 3_000_000_000u32.into_val(&env),
                _ => Symbol::new(&env, "wrong_type").into_val(&env),
            };
            if sample == "auth" {
                env.storage()
                    .persistent()
                    .set(&(Symbol::new(&env, "Counter"), user.clone()), &value);
            } else {
                env.storage().instance().set(&key, &value);
            }
        });
    }
    let mut observations = std::vec![];
    let calls = match sample {
        "hello_world" => std::vec![
            (
                "hello",
                (soroban_sdk::String::from_str(&env, "Stellar"),).into_val(&env)
            ),
            (
                "hello",
                (soroban_sdk::String::from_str(&env, ""),).into_val(&env)
            ),
            (
                "hello",
                (soroban_sdk::String::from_str(&env, "Hello 🌐 — 日本語"),).into_val(&env)
            ),
            ("hello", (7u32,).into_val(&env)),
        ],
        "auth" => [1u32, 7, 0, 1_000_000, u32::MAX]
            .into_iter()
            .map(|n| ("increment", (user.clone(), n).into_val(&env)))
            .collect(),
        "errors" => (0..7).map(|_| ("increment", Vec::new(&env))).collect(),
        _ => (0..3).map(|_| ("increment", Vec::new(&env))).collect(),
    };
    for (name, args) in calls {
        env.cost_estimate().budget().reset_default();
        let result = env.try_invoke_contract::<Val, Error>(&id, &Symbol::new(&env, name), args);
        let result = match result {
            Ok(Ok(v)) => json!({"ok":sc(&env,v)}),
            other => json!({"error":format!("{other:?}")}),
        };
        let snapshot = env.to_snapshot();
        let events: std::vec::Vec<_> = snapshot
            .events
            .0
            .into_iter()
            .filter(|e| e.event.type_ == soroban_sdk::xdr::ContractEventType::Contract)
            .collect();
        let auth = snapshot
            .auth
            .0
            .into_iter()
            .skip(setup_auth)
            .collect::<std::vec::Vec<_>>();
        let state = env.as_contract(&id, || {
            json!({
                "instance":sc(&env,env.storage().instance().all().into_val(&env)),
                "persistent":sc(&env,env.storage().persistent().all().into_val(&env)),
                "ttl":env.storage().instance().get_ttl(),
            })
        });
        observations.push(json!({"result":result,"state":state,"events":events,"auth":auth}));
    }
    Value::Array(observations)
}

fn compare(sample: &str, scenarios: &[&str]) {
    for scenario in scenarios {
        let original = run(sample, false, scenario);
        let rebuilt = run(sample, true, scenario);
        let folder = std::env::var_os("STELLAR_SDK_EXAMPLE_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../docs/decompilation-roundtrip/sdk")
            })
            .join(sample);
        std::fs::write(
            folder.join(format!("host-{scenario}.json")),
            serde_json::to_string_pretty(&json!({"original":original,"rebuilt":rebuilt})).unwrap(),
        )
        .unwrap();
        assert_eq!(
            original, rebuilt,
            "{sample}: {scenario}: return/error, state, authorization, events or TTL differs"
        );
        if *scenario == "normal" {
            assert!(
                original
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|r| r["result"].get("ok").is_some()),
                "Comparison must execute successful behavior"
            );
        }
        if ["overflow", "invalid-type", "denied"].contains(scenario) {
            assert!(
                original[0]["result"].get("error").is_some(),
                "Failure scenario must fail in the original"
            );
        }
    }
}

#[test]
fn sdk_hello_strings_and_invalid_inputs() {
    compare("hello_world", &["normal"]);
}
#[test]
fn sdk_counter_storage_overflow_types_and_ttl() {
    compare(
        "increment",
        &["normal", "overflow", "large", "invalid-type"],
    );
}
#[test]
fn sdk_counter_authorization_and_storage() {
    compare(
        "auth",
        &["normal", "denied", "overflow", "large", "invalid-type"],
    );
}
#[test]
fn sdk_counter_contract_error_and_rollback() {
    compare("errors", &["normal", "overflow", "invalid-type"]);
}
#[test]
fn sdk_event_topics_payload_and_rollback() {
    compare("events", &["normal", "overflow", "invalid-type"]);
}

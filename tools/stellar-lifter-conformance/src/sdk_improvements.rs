//! Local original/rebuilt comparisons for new analyzer rules, not production
//! coverage. Compile the unchanged generated files with check-sdk-regressions.mjs.
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{storage::Instance as _, Address as _, EnvTestConfig, Ledger as _},
    xdr::ScVal,
    Address, Bytes, Env, Error, IntoVal, Symbol, TryFromVal, Val, Vec,
};

fn sc(env: &Env, value: Val) -> Value {
    serde_json::to_value(ScVal::try_from_val(env, &value).unwrap()).unwrap()
}
fn run(evidence: &str, name: &str, rebuilt: bool, scenario: &str) -> Value {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/decompilation-roundtrip")
        .join(evidence)
        .join("regressions");
    let wasm = std::fs::read(root.join(name).join(if rebuilt {
        "rebuilt.wasm"
    } else {
        "original.wasm"
    }))
    .unwrap();
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.ledger().set_sequence_number(123_456);
    env.mock_all_auths();
    let creator = Address::generate(&env);
    let owner = Address::generate(&env);
    let deployer = env.deployer().with_address(creator, [0; 32]);
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    env.cost_estimate().budget().reset_default();
    let id = deployer.deploy_contract(soroban_sdk::ContractExecutable::Wasm(hash), ());
    if scenario != "absent" && ["owner", "flag"].contains(&name) {
        env.as_contract(&id, || {
            let value: Val = if scenario == "wrong" {
                Symbol::new(&env, "wrong").into_val(&env)
            } else if name == "owner" {
                owner.into_val(&env)
            } else {
                (scenario == "true").into_val(&env)
            };
            env.storage()
                .instance()
                .set(&Symbol::new(&env, "COUNTER"), &value);
        });
    }
    let calls: std::vec::Vec<(&str, Vec<Val>)> = match name {
        "choose" => [0, 1, 2, 3, 127, 3_000_000_000, u32::MAX]
            .into_iter()
            .map(|v| ("choose", (v,).into_val(&env)))
            .chain([("choose", (true,).into_val(&env))])
            .collect(),
        "roundtrip" => [0, 1, 127, 65_535, 3_000_000_000, u32::MAX]
            .into_iter()
            .map(|v| ("roundtrip", (v,).into_val(&env)))
            .chain([("roundtrip", (Symbol::new(&env, "bad"),).into_val(&env))])
            .collect(),
        "byte" => std::vec![("byte", Vec::new(&env)), ("word", Vec::new(&env))],
        "sequence" => std::vec![
            ("sequence", Vec::new(&env)),
            ("bytes_length", (Bytes::new(&env),).into_val(&env)),
            (
                "bytes_length",
                (Bytes::from_array(&env, &[0, 1, 255]),).into_val(&env)
            ),
            ("bytes_length", (7u32,).into_val(&env)),
            ("vector_length", (Vec::<Val>::new(&env),).into_val(&env)),
            (
                "vector_length",
                (Vec::from_array(&env, [0u32, 1, 7]),).into_val(&env)
            ),
            ("vector_length", (false,).into_val(&env)),
        ],
        _ => std::vec![(name, Vec::new(&env))],
    };
    let mut observations = std::vec![];
    for (method, args) in calls {
        env.cost_estimate().budget().reset_default();
        let result = if evidence != "sdk-improvements-2026-11-07" {
            super::sdk_pass2::invoke(&env, &id, method, args)
        } else {
            let result =
                env.try_invoke_contract::<Val, Error>(&id, &Symbol::new(&env, method), args);
            let result = match result {
                Ok(Ok(value)) => json!({"ok":sc(&env,value)}),
                other => json!({"error":format!("{other:?}")}),
            };
            result
        };
        let snapshot = env.to_snapshot();
        let events = snapshot
            .events
            .0
            .into_iter()
            .filter(|e| e.event.type_ == soroban_sdk::xdr::ContractEventType::Contract)
            .collect::<std::vec::Vec<_>>();
        let state = env.as_contract(&id, || {
            sc(&env, env.storage().instance().all().into_val(&env))
        });
        observations.push(json!({"result":result,"events":events,"state":state}));
    }
    Value::Array(observations)
}
fn compare(name: &str, scenarios: &[&str]) {
    compare_in("sdk-improvements-2026-11-07", name, scenarios);
}
pub(super) fn compare_in(evidence: &str, name: &str, scenarios: &[&str]) {
    for scenario in scenarios {
        let original = run(evidence, name, false, scenario);
        let rebuilt = run(evidence, name, true, scenario);
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../docs/decompilation-roundtrip")
            .join(evidence)
            .join("regressions")
            .join(name);
        if evidence != "sdk-improvements-2026-11-07" {
            std::fs::write(
                root.join(format!("host-{scenario}.json")),
                serde_json::to_string_pretty(&json!({"original":original,"rebuilt":rebuilt}))
                    .unwrap(),
            )
            .unwrap();
        }
        assert_eq!(original, rebuilt, "{name}: {scenario}");
        if ["normal", "true", "false", "typed"].contains(scenario) {
            assert!(
                original
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|r| r["result"].get("ok").is_some()),
                "Successful behavior must actually execute"
            );
        }
    }
}
#[test]
fn sdk_switch_cases_and_default() {
    compare("choose", &["normal"]);
}
#[test]
fn sdk_memory_payload_keeps_u32_range() {
    compare("roundtrip", &["normal"]);
}
#[test]
fn sdk_unsigned_wide_loads() {
    compare("byte", &["normal"]);
}
#[test]
fn sdk_ledger_and_lengths() {
    compare("sequence", &["normal"]);
}
#[test]
fn sdk_contract_error_code() {
    compare("reject", &["failure"]);
}
#[test]
fn sdk_guarded_address_storage() {
    compare("owner", &["typed", "wrong", "absent"]);
}
#[test]
fn sdk_guarded_bool_storage() {
    compare("flag", &["true", "false", "wrong", "absent"]);
}

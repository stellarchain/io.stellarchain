//! Exact generated SDK sources, executed against original bytecode in the
//! official local host. This uses the host entry point to retain error codes.
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig, Ledger as _,
    },
    xdr::{HostFunction, InvokeContractArgs, ScVal},
    Address, Bytes, Env, IntoVal, Symbol, TryFromVal, Val, Vec,
};
fn root(evidence: &str) -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/decompilation-roundtrip")
        .join(evidence)
        .join("regressions")
}
fn sc(env: &Env, v: Val) -> ScVal {
    ScVal::try_from_val(env, &v).unwrap()
}
pub(super) fn invoke(env: &Env, id: &Address, name: &str, args: Vec<Val>) -> Value {
    env.cost_estimate().budget().reset_default();
    let args = InvokeContractArgs {
        contract_address: match sc(env, id.into_val(env)) {
            ScVal::Address(a) => a,
            _ => unreachable!(),
        },
        function_name: name.try_into().unwrap(),
        args: args
            .iter()
            .map(|v| sc(env, v))
            .collect::<std::vec::Vec<_>>()
            .try_into()
            .unwrap(),
    };
    match env
        .host()
        .invoke_function(HostFunction::InvokeContract(args))
    {
        Ok(v) => json!({"ok": v}),
        Err(e) => json!({"error": format!("{:?}",e.error)}),
    }
}
fn run(evidence: &str, name: &str, rebuilt: bool, scenario: &str) -> Value {
    let wasm = std::fs::read(root(evidence).join(name).join(if rebuilt {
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
    let other = Address::generate(&env);
    let deployer = env.deployer().with_address(creator, [0; 32]);
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    env.cost_estimate().budget().reset_default();
    let id = deployer.deploy_contract(soroban_sdk::ContractExecutable::Wasm(hash), ());
    let key = Symbol::new(&env, "COUNTER");
    if scenario != "absent" && ["reversed", "negated", "erase", "touch"].contains(&name) {
        env.as_contract(&id, || {
            let v: Val = if scenario == "wrong" {
                7u32.into_val(&env)
            } else if name == "reversed" {
                owner.clone().into_val(&env)
            } else {
                (scenario != "false").into_val(&env)
            };
            if ["erase", "touch"].contains(&name) {
                env.storage().persistent().set(&key, &v)
            } else {
                env.storage().instance().set(&key, &v)
            }
        });
    }
    let calls: std::vec::Vec<Vec<Val>> = match name {
        "masked" | "bounded" | "signed" => {
            [0u32, 1, 63, 64, 65, i32::MAX as u32, 1 << 31, u32::MAX]
                .into_iter()
                .map(|v| (v,).into_val(&env))
                .chain([(true,).into_val(&env)])
                .collect()
        }
        "same_address" => std::vec![
            (owner.clone(), owner.clone()).into_val(&env),
            (owner.clone(), other).into_val(&env),
            (owner, 1u32).into_val(&env)
        ],
        "touch" => {
            if scenario == "invalid" {
                std::vec![(500u32, 100u32).into_val(&env)]
            } else {
                std::vec![
                    (500u32, 10_000u32).into_val(&env),
                    (5_000u32, 10_000u32).into_val(&env),
                    (500u32, 20_000u32).into_val(&env),
                    (true, 10_000u32).into_val(&env)
                ]
            }
        }
        _ => std::vec![Vec::new(&env)],
    };
    let mut observations = std::vec![];
    for args in calls {
        let result = invoke(&env, &id, name, args);
        let state = env.as_contract(&id, || {
            let present = env.storage().persistent().has(&key);
            json!({"instance":sc(&env,env.storage().instance().all().into_val(&env)),
                "persistent":sc(&env,env.storage().persistent().all().into_val(&env)),
                "ttl":if present {Some(env.storage().persistent().get_ttl(&key))} else {None}})
        });
        observations.push(json!({"result":result,"state":state}));
    }
    Value::Array(observations)
}
fn compare(name: &str, scenarios: &[&str]) {
    compare_in("sdk-pass2-2026-11-07", name, scenarios);
}
pub(super) fn compare_in(evidence: &str, name: &str, scenarios: &[&str]) {
    for scenario in scenarios {
        let original = run(evidence, name, false, scenario);
        let rebuilt = run(evidence, name, true, scenario);
        std::fs::write(
            root(evidence)
                .join(name)
                .join(format!("host-{scenario}.json")),
            serde_json::to_string_pretty(&json!({"original":original,"rebuilt":rebuilt})).unwrap(),
        )
        .unwrap();
        assert_eq!(original, rebuilt, "{name} {scenario}");
        if name == "touch" && *scenario == "normal" {
            assert_eq!(
                original[0]["state"]["ttl"],
                json!(4095),
                "Below threshold leaves TTL unchanged"
            );
            assert_eq!(
                original[1]["state"]["ttl"],
                json!(10_000),
                "Dynamic threshold must actually extend TTL"
            );
        }
        if name == "touch" && *scenario == "normal" {
            assert_eq!(
                original[2]["state"]["ttl"],
                json!(10_000),
                "Above threshold must not extend again"
            );
        }
        if *scenario == "normal" {
            assert!(
                original
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|o| o["result"].get("ok").is_some()),
                "Must execute a success, not matching failures"
            );
        }
    }
}
#[test]
fn encoded_u32_mask_bound_signedness() {
    for name in ["masked", "bounded", "signed"] {
        compare(name, &["normal"])
    }
}
#[test]
fn partial_i64_store32() {
    compare("packed_stores", &["normal"])
}
#[test]
fn reversed_address_guard() {
    compare("reversed", &["normal", "wrong", "absent"])
}
#[test]
fn negated_storage_presence() {
    compare("negated", &["normal", "false", "absent"])
}
#[test]
fn remove_persistent_entry() {
    compare("erase", &["normal", "absent"])
}
#[test]
fn dynamic_storage_ttl() {
    compare("touch", &["normal", "invalid", "absent"])
}
#[test]
fn address_comparisons() {
    compare("same_address", &["normal"])
}

#[test]
fn production_sdk_methods_match_without_normalizing_host_errors() {
    for (label, prefix, scenarios) in [
        ("forwarder", "c4c0d4750e24", &["normal", "denied"][..]),
        ("router", "c99539b023df", &["normal"][..]),
        ("initializer", "515e6582a312", &["normal"][..]),
        ("pool", "22dff7242d2b", &["normal"][..]),
        ("owner", "0f47726d71a4", &["normal", "denied"][..]),
        ("fees", "131db85e62b0", &["normal"][..]),
        ("registry", "84a88013828d", &["normal"][..]),
    ] {
        super::sdk_improvements_real::compare_in("sdk-pass2-2026-11-07", label, prefix, scenarios);
    }
}

#[test]
fn earlier_patterns_rebuilt_by_the_current_engine_keep_exact_errors() {
    for (name, scenarios) in [
        ("choose", &["normal"][..]),
        ("roundtrip", &["normal"][..]),
        ("byte", &["normal"][..]),
        ("sequence", &["normal"][..]),
        ("reject", &["failure"][..]),
        ("owner", &["typed", "wrong", "absent"][..]),
        ("flag", &["true", "false", "wrong", "absent"][..]),
    ] {
        super::sdk_improvements::compare_in("sdk-pass2-2026-11-07", name, scenarios);
    }
}

//! Differential scenarios for six real programs in the retained top-100 corpus.
//! Partial SDK code is deployed only for the named recovered methods. No network.
use super::sdk_artifacts::{archived_evidence, Top100Builds, WasmPair, INITIAL_EVIDENCE};
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig,
    },
    xdr::ScVal,
    Address, Bytes, Env, IntoVal, Symbol, TryFromVal, Val, Vec,
};
use std::path::Path;

pub(super) const CASES: [(&str, &str, &[&str]); 7] = [
    (
        "forwarder",
        "c4c0d4750e245d3a8e85dfd18abbef0c947dfc0e786e18510f796b8a4211c837",
        &["normal", "denied"],
    ),
    (
        "router",
        "c99539b023df4a28d7857d33ca4c915c2e20fec04f12b125132b84fbdf94dad3",
        &["normal"],
    ),
    (
        "initializer",
        "515e6582a312d50c5069e755f73faba3f7af8c5402542ae46509c6d1c7772da9",
        &["normal"],
    ),
    (
        "pool",
        "22dff7242d2bc0ea4a4727b4b2cac33b188304d5945740ad24d8a33a5d22741e",
        &["normal"],
    ),
    (
        "owner",
        "0f47726d71a47b39c900462061015d98625d65bbfd74821dd4ae4bafc0b71f2c",
        &["normal", "denied"],
    ),
    (
        "fees",
        "131db85e62b0f7e3683bf4b5a6ae22b801d9acb2effd5cf3d78e9921b77b7c94",
        &["normal"],
    ),
    (
        "registry",
        "84a88013828d4c4f4e4f5d0fa2f686050d69889384a044eab3ec4b1169f810ea",
        &["normal"],
    ),
];
fn sc(env: &Env, value: Val) -> Value {
    serde_json::to_value(ScVal::try_from_val(env, &value).unwrap()).unwrap()
}
fn observe(env: &Env, id: &Address, name: &str, args: Vec<Val>, skip_auth: usize) -> Value {
    env.cost_estimate().budget().reset_default();
    let address: Val = id.into_val(env);
    let args = soroban_sdk::xdr::InvokeContractArgs {
        contract_address: match ScVal::try_from_val(env, &address).unwrap() {
            ScVal::Address(address) => address,
            _ => unreachable!(),
        },
        function_name: name.try_into().unwrap(),
        args: args
            .iter()
            .map(|v| ScVal::try_from_val(env, &v).unwrap())
            .collect::<std::vec::Vec<_>>()
            .try_into()
            .unwrap(),
    };
    let result = match env
        .host()
        .invoke_function(soroban_sdk::xdr::HostFunction::InvokeContract(args))
    {
        Ok(v) => json!({"ok":v}),
        Err(e) => json!({"error":format!("{:?}",e.error)}),
    };
    let snapshot = env.to_snapshot();
    let events = snapshot
        .events
        .0
        .into_iter()
        .filter(|e| e.event.type_ == soroban_sdk::xdr::ContractEventType::Contract)
        .collect::<std::vec::Vec<_>>();
    let auth = snapshot
        .auth
        .0
        .into_iter()
        .skip(skip_auth)
        .collect::<std::vec::Vec<_>>();
    let state=env.as_contract(id,||json!({"instance":sc(env,env.storage().instance().all().into_val(env)),"persistent":sc(env,env.storage().persistent().all().into_val(env)),"ttl":env.storage().instance().get_ttl()}));
    json!({"result":result,"events":events,"auth":auth,"state":state})
}
fn run(wasm: &[u8], label: &str, scenario: &str) -> Value {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths_allowing_non_root_auth();
    let admin = Address::generate(&env);
    let other = Address::generate(&env);
    let third = Address::generate(&env);
    let deployer = env.deployer().with_address(admin.clone(), [0; 32]);
    let code = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, wasm));
    env.cost_estimate().budget().reset_default();
    let executable = soroban_sdk::ContractExecutable::Wasm(code);
    let id = match label {
        "owner" => deployer.deploy_contract(executable, (admin.clone(),)),
        "fees" => deployer.deploy_contract(
            executable,
            (
                admin.clone(),
                other.clone(),
                third.clone(),
                25u32,
                10_000u32,
            ),
        ),
        _ => deployer.deploy_contract(executable, ()),
    };
    let skip_auth = env.to_snapshot().auth.0.len();
    if scenario == "denied" {
        env.set_auths(&[]);
    } else {
        env.mock_all_auths_allowing_non_root_auth();
    }
    let mut observations = std::vec![];
    let mut call = |name, args| observations.push(observe(&env, &id, name, args, skip_auth));
    match label {
        "forwarder" => {
            call("require_owner", Vec::new(&env));
            call("init_owner", (admin.clone(),).into_val(&env));
            call("init_owner", (other.clone(),).into_val(&env));
            call("require_owner", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&Symbol::new(&env, "PNDGOWNR"), &third);
            });
            call("cancel_ownership_transfer", Vec::new(&env));
            call("set_new_owner", (other.clone(),).into_val(&env));
            call("require_owner", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&Symbol::new(&env, "OWNER"), &7u32);
            });
            call("require_owner", Vec::new(&env));
        }
        "router" => {
            if scenario == "wrong-admin" {
                env.as_contract(&id, || {
                    env.storage()
                        .instance()
                        .set(&(Symbol::new(&env, "Admin"),), &7u32);
                });
            }
            call("version", Vec::new(&env));
            call("init_admin", (admin.clone(),).into_val(&env));
            call("init_admin", (other.clone(),).into_val(&env));
            call("get_plane", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&(Symbol::new(&env, "PoolPlane"),), &other)
            });
            call("get_plane", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&(Symbol::new(&env, "PoolPlane"),), &7u32)
            });
            call("get_plane", Vec::new(&env));
            call("get_protocol_fee_fraction", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&(Symbol::new(&env, "ProtocolFeeFraction"),), &u32::MAX)
            });
            call("get_protocol_fee_fraction", Vec::new(&env));
        }
        "initializer" => {
            call("init", (admin.clone(),).into_val(&env));
            call("init", (other.clone(),).into_val(&env));
            call("init", (7u32,).into_val(&env));
        }
        "pool" => {
            call("version", Vec::new(&env));
            call("get_fee_fraction", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&(Symbol::new(&env, "Fee"),), &123u32)
            });
            call("get_fee_fraction", Vec::new(&env));
            call("init_pools_plane", (other.clone(),).into_val(&env));
            call("init_pools_plane", (third.clone(),).into_val(&env));
            call("get_reward_destination", Vec::new(&env));
            call("get_protocol_fee_fraction", Vec::new(&env));
        }
        "owner" => {
            call("owner", Vec::new(&env));
            call("is_executor", (other.clone(),).into_val(&env));
            env.as_contract(&id, || {
                env.storage()
                    .persistent()
                    .set(&(Symbol::new(&env, "Executor"), other.clone()), &false)
            });
            call("is_executor", (other.clone(),).into_val(&env));
            call("set_owner", (other.clone(),).into_val(&env));
            call("owner", Vec::new(&env));
            call("set_owner", (7u32,).into_val(&env));
        }
        "fees" => {
            call("get_router", Vec::new(&env));
            call("get_fee_destination", Vec::new(&env));
            call("get_max_swap_fee_fraction", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&(Symbol::new(&env, "MaxSwapFeeFraction"),), &u32::MAX)
            });
            call("get_max_swap_fee_fraction", Vec::new(&env));
        }
        "registry" => {
            call("is_supported_asset", (other.clone(),).into_val(&env));
            env.as_contract(&id, || {
                env.storage().persistent().set(
                    &(Symbol::new(&env, "SupportedAssets"), other.clone()),
                    &false,
                )
            });
            call("is_supported_asset", (other.clone(),).into_val(&env));
            call("get_domain_type_hash", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage().instance().set(
                    &(Symbol::new(&env, "DomainTypeHash"),),
                    &Bytes::from_array(&env, &[0, 1, 255]),
                )
            });
            call("get_domain_type_hash", Vec::new(&env));
            env.as_contract(&id, || {
                env.storage()
                    .instance()
                    .set(&(Symbol::new(&env, "DomainTypeHash"),), &false)
            });
            call("get_domain_type_hash", Vec::new(&env));
        }
        _ => panic!("Unknown real scenario"),
    }
    Value::Array(observations)
}
fn compare(label: &str, scenarios: &[&str]) {
    compare_in(INITIAL_EVIDENCE, label, scenarios);
}
pub(super) fn compare_in(evidence: &str, label: &str, scenarios: &[&str]) {
    let root = archived_evidence(evidence);
    let (_, hash, _) = CASES
        .into_iter()
        .find(|case| case.0 == label)
        .expect("Unknown real scenario");
    let pair = Top100Builds::read(&root).pair(hash);
    compare_verified(
        &root,
        evidence == INITIAL_EVIDENCE,
        label,
        hash,
        scenarios,
        &pair,
    );
}

pub(super) fn compare_cases(evidence: &str, root: &Path, pairs: [WasmPair; CASES.len()]) {
    for ((label, hash, scenarios), pair) in CASES.into_iter().zip(pairs) {
        compare_verified(
            root,
            evidence == INITIAL_EVIDENCE,
            label,
            hash,
            scenarios,
            &pair,
        );
    }
}

fn compare_verified(
    root: &Path,
    initial: bool,
    label: &str,
    hash: &str,
    scenarios: &[&str],
    pair: &WasmPair,
) {
    let reports = root.join("real-host");
    let prefix = &hash[..12];
    for &scenario in scenarios {
        let original = run(pair.bytes(false), label, scenario);
        let rebuilt = run(pair.bytes(true), label, scenario);
        // Historical evidence stays immutable; record the new run separately.
        if !initial {
            std::fs::create_dir_all(&reports).unwrap();
            std::fs::write(reports.join(format!("{label}-{scenario}.json")),serde_json::to_string_pretty(&json!({"programPrefix":prefix,"scope":"Named recovered methods only; partial SDK is not the full contract","original":original,"rebuilt":rebuilt})).unwrap()).unwrap();
        }
        assert_eq!(original, rebuilt, "{label}: {scenario}");
        if label == "router" && scenario == "wrong-admin" {
            for i in [1, 2] {
                assert_eq!(
                    original[i]["result"],
                    json!({"error":"Error(WasmVm, InvalidAction)"}),
                    "Wrong stored admin must fail conversion, not return the initialized error"
                );
            }
        }
        assert!(
            original
                .as_array()
                .unwrap()
                .iter()
                .any(|r| r["result"].get("ok").is_some()),
            "A real successful method must execute"
        );
        if label == "forwarder" && scenario == "normal" {
            for i in [1, 3, 4, 5, 6] {
                assert!(
                    original[i]["result"].get("ok").is_some(),
                    "Forwarder success {i}"
                );
            }
            for i in [0, 2, 7] {
                assert!(
                    original[i]["result"].get("error").is_some(),
                    "Forwarder failure {i}"
                );
            }
            assert_ne!(
                original[3]["state"], original[6]["state"],
                "Ownership must actually change"
            );
        }
        if scenario == "denied" {
            assert!(
                original
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|r| r["result"].get("error").is_some()),
                "Denied auth must be exercised"
            );
        }
    }
}
#[test]
fn sdk_real_router_initialization_errors_and_getters() {
    compare("router", &["normal"]);
}
#[test]
fn sdk_real_initializer_rejects_reinitialization_and_wrong_type() {
    compare("initializer", &["normal"]);
}
#[test]
fn sdk_real_pool_state_errors_and_current_address() {
    compare("pool", &["normal"]);
}
#[test]
fn sdk_real_owner_auth_and_persistent_membership() {
    compare("owner", &["normal", "denied"]);
}
#[test]
fn sdk_real_constructor_and_fee_reads() {
    compare("fees", &["normal"]);
}
#[test]
fn sdk_real_registry_bytes_and_membership() {
    compare("registry", &["normal"]);
}

//! Differential scenarios for six real programs in the retained top-100 corpus.
//! Partial SDK code is deployed only for the named recovered methods. No network.
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig,
    },
    xdr::ScVal,
    Address, Bytes, Env, IntoVal, Symbol, TryFromVal, Val, Vec,
};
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
fn run(evidence: &str, label: &str, prefix: &str, rebuilt: bool, scenario: &str) -> Value {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/decompilation-roundtrip")
        .join(evidence);
    let report: Value =
        serde_json::from_slice(&std::fs::read(root.join("top100/results.json")).unwrap()).unwrap();
    let matches = report["programs"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|p| p["hash"].as_str().unwrap().starts_with(prefix))
        .collect::<std::vec::Vec<_>>();
    assert_eq!(matches.len(), 1, "Pinned real program identity");
    let hash = matches[0]["hash"].as_str().unwrap();
    let path = root.join("top100/programs").join(hash).join(if rebuilt {
        "sdk/rebuilt.wasm"
    } else {
        "original.wasm"
    });
    let wasm = std::fs::read(path).unwrap();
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
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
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
fn compare(label: &str, prefix: &str, scenarios: &[&str]) {
    compare_in("sdk-improvements-2026-11-07", label, prefix, scenarios);
}
pub(super) fn compare_in(evidence: &str, label: &str, prefix: &str, scenarios: &[&str]) {
    for &scenario in scenarios {
        let original = run(evidence, label, prefix, false, scenario);
        let rebuilt = run(evidence, label, prefix, true, scenario);
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../docs/decompilation-roundtrip")
            .join(evidence)
            .join("real-host");
        // Historical evidence stays immutable; record the new run separately.
        if evidence != "sdk-improvements-2026-11-07" {
            std::fs::create_dir_all(&root).unwrap();
            std::fs::write(root.join(format!("{label}-{scenario}.json")),serde_json::to_string_pretty(&json!({"programPrefix":prefix,"scope":"Named recovered methods only; partial SDK is not the full contract","original":original,"rebuilt":rebuilt})).unwrap()).unwrap();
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
    compare("router", "c99539b023df", &["normal"]);
}
#[test]
fn sdk_real_initializer_rejects_reinitialization_and_wrong_type() {
    compare("initializer", "515e6582a312", &["normal"]);
}
#[test]
fn sdk_real_pool_state_errors_and_current_address() {
    compare("pool", "22dff7242d2b", &["normal"]);
}
#[test]
fn sdk_real_owner_auth_and_persistent_membership() {
    compare("owner", "0f47726d71a4", &["normal", "denied"]);
}
#[test]
fn sdk_real_constructor_and_fee_reads() {
    compare("fees", "131db85e62b0", &["normal"]);
}
#[test]
fn sdk_real_registry_bytes_and_membership() {
    compare("registry", "84a88013828d", &["normal"]);
}

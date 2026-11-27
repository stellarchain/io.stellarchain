//! Full public-interface round trip of the retained Mainnet conditional-swap
//! contract. Original and unchanged SDK rebuild run at the same local address.
use serde_json::{json, Value};
use soroban_env_common::Env as _;
use soroban_sdk::{
    contract, contractevent, contractimpl,
    testutils::{
        storage::{Instance as _, Persistent as _, Temporary as _},
        Address as _, EnvTestConfig,
    },
    xdr::{HostFunction, InvokeContractArgs, ScVal},
    Address, Bytes, Env, Error, IntoVal, Symbol, TryFromVal, Val, Vec,
};

#[contract]
pub(super) struct Balance;
#[contractimpl]
impl Balance {
    pub fn balance(env: Env, _user: Address) -> Val {
        if env
            .storage()
            .instance()
            .get::<_, bool>(&Symbol::new(&env, "fail"))
            .unwrap_or(false)
        {
            env.panic_with_error(Error::from_contract_error(76));
        }
        if env
            .storage()
            .instance()
            .get::<_, bool>(&Symbol::new(&env, "wrong"))
            .unwrap_or(false)
        {
            return true.into_val(&env);
        }
        let n: i128 = env
            .storage()
            .instance()
            .get(&Symbol::new(&env, "balance"))
            .unwrap();
        if env
            .storage()
            .instance()
            .get::<_, bool>(&Symbol::new(&env, "object"))
            .unwrap_or(false)
        {
            return env
                .host()
                .obj_from_i128_pieces((n >> 64) as i64, n as u64)
                .unwrap()
                .into();
        }
        n.into_val(&env)
    }
}
#[contractevent]
struct Swapped {
    user: Address,
    in_idx: u32,
    out_idx: u32,
    amount: u128,
    output: u128,
}
#[contract]
pub(super) struct Pool;
#[contractimpl]
impl Pool {
    pub fn swap(
        env: Env,
        user: Address,
        in_idx: u32,
        out_idx: u32,
        in_amount: Val,
        out_min: Val,
    ) -> Val {
        user.require_auth();
        let amount = u128::try_from_val(&env, &in_amount).unwrap();
        let min = u128::try_from_val(&env, &out_min).unwrap();
        if env
            .storage()
            .instance()
            .get::<_, bool>(&Symbol::new(&env, "fail"))
            .unwrap_or(false)
        {
            env.panic_with_error(Error::from_contract_error(77));
        }
        let output: u128 = env
            .storage()
            .instance()
            .get(&Symbol::new(&env, "output"))
            .unwrap();
        if output < min {
            env.panic_with_error(Error::from_contract_error(78));
        }
        env.storage().persistent().set(
            &Symbol::new(&env, "last"),
            &(
                user.clone(),
                in_idx,
                out_idx,
                amount,
                min,
                in_amount.get_tag() as u32,
                out_min.get_tag() as u32,
            ),
        );
        let calls: u32 = env
            .storage()
            .persistent()
            .get(&Symbol::new(&env, "calls"))
            .unwrap_or(0);
        env.storage()
            .persistent()
            .set(&Symbol::new(&env, "calls"), &(calls + 1));
        Swapped {
            user,
            in_idx,
            out_idx,
            amount,
            output,
        }
        .publish(&env);
        if env
            .storage()
            .instance()
            .get::<_, bool>(&Symbol::new(&env, "wrong"))
            .unwrap_or(false)
        {
            return false.into_val(&env);
        }
        if env
            .storage()
            .instance()
            .get::<_, bool>(&Symbol::new(&env, "object"))
            .unwrap_or(false)
        {
            return env
                .host()
                .obj_from_u128_pieces((output >> 64) as u64, output as u64)
                .unwrap()
                .into();
        }
        output.into_val(&env)
    }
}
#[contract]
pub(super) struct Driver;
#[contractimpl]
impl Driver {
    // Construct noncanonical small-valued numeric objects inside the host,
    // since XDR arguments alone would canonicalize them before invocation.
    pub fn run(env: Env, target: Address, mut args: Vec<Val>) -> Val {
        let signed = i128::try_from_val(&env, &args.get(2).unwrap()).unwrap();
        args.set(
            2,
            env.host()
                .obj_from_i128_pieces((signed >> 64) as i64, signed as u64)
                .unwrap()
                .into(),
        );
        for index in [7, 8] {
            let n = u128::try_from_val(&env, &args.get(index).unwrap()).unwrap();
            args.set(
                index,
                env.host()
                    .obj_from_u128_pieces((n >> 64) as u64, n as u64)
                    .unwrap()
                    .into(),
            );
        }
        env.invoke_contract(&target, &Symbol::new(&env, "swap_if"), args)
    }
}
fn root() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/decompilation-roundtrip/sdk-complete-2026-11-07/swap-if")
}
pub(super) fn sc(env: &Env, v: Val) -> ScVal {
    ScVal::try_from_val(env, &v).unwrap()
}
pub(super) fn invoke(env: &Env, id: &Address, name: &str, args: Vec<Val>) -> Value {
    env.cost_estimate().budget().reset_default();
    let hf = InvokeContractArgs {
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
    match env.host().invoke_function(HostFunction::InvokeContract(hf)) {
        Ok(v) => json!({"ok":v}),
        Err(e) => json!({"error":format!("{:?}",e.error)}),
    }
}
fn run(rebuilt: bool, scenario: &str) -> Value {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths_allowing_non_root_auth();
    let creator = Address::generate(&env);
    let user = Address::generate(&env);
    let balance = env.register(Balance, ());
    let pool = env.register(Pool, ());
    let driver = env.register(Driver, ());
    let program = root()
        .parent()
        .unwrap()
        .join("top100/programs/196c8249a203dcdc1fd4e7381472cb37a960adaf6d2f1c7a069b93f3bdea68a2");
    let wasm = std::fs::read(program.join(if rebuilt {
        "sdk/rebuilt.wasm"
    } else {
        "original.wasm"
    }))
    .unwrap();
    env.cost_estimate().budget().reset_default();
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    env.cost_estimate().budget().reset_default();
    let id = env
        .deployer()
        .with_address(creator, [0; 32])
        .deploy_contract(soroban_sdk::ContractExecutable::Wasm(hash), ());
    let (bal, min, amount, output, object) = match scenario {
        "negative" => (-1, -2, 17, 34, false),
        "signed-min" => (i128::MIN, i128::MIN, 0, 0, false),
        "signed-max" => (i128::MAX, i128::MAX, u128::MAX, u128::MAX, false),
        "small-limit" => (
            (1i128 << 55) - 1,
            (1i128 << 55) - 1,
            (1u128 << 56) - 1,
            (1u128 << 56) - 1,
            false,
        ),
        "object-limit" => (1i128 << 55, 1i128 << 55, 1u128 << 56, 1u128 << 56, false),
        "large" => (
            1i128 << 100,
            1i128 << 100,
            1u128 << 100,
            1u128 << 100,
            false,
        ),
        "below" => (99, 100, 17, 34, false),
        "object-small" => (100, 100, 17, 34, true),
        "object-negative" => (-1, -2, 0, 0, true),
        _ => (100, 100, 17, 34, false),
    };
    env.as_contract(&balance, || {
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "balance"), &bal);
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "wrong"), &(scenario == "wrong-balance"));
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "fail"), &(scenario == "balance-failure"));
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "object"), &object);
    });
    env.as_contract(&pool, || {
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "output"), &output);
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "wrong"), &(scenario == "wrong-output"));
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "fail"), &(scenario == "swap-failure"));
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "object"), &object);
    });
    let mut args: Vec<Val> = (
        user.clone(),
        balance.clone(),
        min,
        pool.clone(),
        balance.clone(),
        0u32,
        u32::MAX,
        amount,
        if scenario == "slippage" {
            35u128
        } else {
            0u128
        },
    )
        .into_val(&env);
    if scenario == "invalid-argument" {
        args.set(5, true.into_val(&env));
    }
    let skip_auth = env.to_snapshot().auth.0.len();
    if scenario == "denied" {
        env.set_auths(&[]);
    } else {
        env.mock_all_auths_allowing_non_root_auth();
    }
    let result = if object {
        invoke(&env, &driver, "run", (id.clone(), args).into_val(&env))
    } else {
        invoke(&env, &id, "swap_if", args)
    };
    let snapshot = env.to_snapshot();
    let events = snapshot
        .events
        .0
        .into_iter()
        .filter(|e| e.event.type_ == soroban_sdk::xdr::ContractEventType::Contract)
        .collect::<std::vec::Vec<_>>();
    let state=[id.clone(),balance,pool.clone()].iter().map(|id|env.as_contract(id,||json!({"instance":sc(&env,env.storage().instance().all().into_val(&env)),"persistent":sc(&env,env.storage().persistent().all().into_val(&env)),"temporary":sc(&env,env.storage().temporary().all().into_val(&env))}))).collect::<std::vec::Vec<_>>();
    let calls = env.as_contract(&pool, || {
        env.storage()
            .persistent()
            .get::<_, u32>(&Symbol::new(&env, "calls"))
            .unwrap_or(0)
    });
    let success = ![
        "below",
        "denied",
        "balance-failure",
        "swap-failure",
        "slippage",
        "wrong-balance",
        "wrong-output",
        "invalid-argument",
    ]
    .contains(&scenario);
    if success {
        assert_eq!(
            result,
            json!({"ok":sc(&env,output.into_val(&env))}),
            "{scenario}: actual return"
        );
        assert_eq!(calls, 1, "Swap must actually execute");
    } else {
        assert!(result.get("error").is_some(), "{scenario}: must fail");
        assert_eq!(calls, 0, "Failed invocation must roll back all writes");
    }
    json!({"result":result,"calls":calls,"state":state,"auth":snapshot.auth.0.into_iter().skip(skip_auth).collect::<std::vec::Vec<_>>(),"events":events})
}
#[test]
fn complete_production_contract_matches_state_auth_events_and_exact_errors() {
    let scenarios = [
        "normal",
        "negative",
        "signed-min",
        "signed-max",
        "small-limit",
        "object-limit",
        "large",
        "below",
        "denied",
        "balance-failure",
        "swap-failure",
        "slippage",
        "wrong-balance",
        "wrong-output",
        "invalid-argument",
        "object-small",
        "object-negative",
    ];
    let mut results = std::vec![];
    for scenario in scenarios {
        let original = run(false, scenario);
        let rebuilt = run(true, scenario);
        results.push(json!({"scenario":scenario,"original":original,"rebuilt":rebuilt}));
        std::fs::write(
            root().join("host-comparisons.json"),
            serde_json::to_string_pretty(&results).unwrap(),
        )
        .unwrap();
        assert_eq!(
            results.last().unwrap()["original"],
            results.last().unwrap()["rebuilt"],
            "{scenario}"
        );
    }
}

#[test]
fn failed_numeric_conversion_preserves_the_original_error_record() {
    compare_decode_in("sdk-complete-2026-11-07");
}
pub(super) fn compare_decode_in(evidence: &str) {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/decompilation-roundtrip")
        .join(evidence)
        .join("regressions/decode_error");
    let mut rows = std::vec![];
    for scenario in [
        "zero", "small", "negative", "large", "u128", "bool", "missing",
    ] {
        let mut results = std::vec![];
        for rebuilt in [false, true] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
                ..Default::default()
            });
            env.mock_all_auths();
            let creator = Address::generate(&env);
            let wasm = std::fs::read(root.join(if rebuilt {
                "rebuilt.wasm"
            } else {
                "original.wasm"
            }))
            .unwrap();
            let code = env
                .deployer()
                .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
            env.cost_estimate().budget().reset_default();
            let id = env
                .deployer()
                .with_address(creator, [0; 32])
                .deploy_contract(soroban_sdk::ContractExecutable::Wasm(code), ());
            if scenario != "missing" {
                env.as_contract(&id, || {
                    let value: Val = match scenario {
                        "zero" => 0i128.into_val(&env),
                        "small" => 123i128.into_val(&env),
                        "negative" => (-7i128).into_val(&env),
                        "large" => (1i128 << 100).into_val(&env),
                        "u128" => 17u128.into_val(&env),
                        _ => true.into_val(&env),
                    };
                    env.storage()
                        .instance()
                        .set(&Symbol::new(&env, "COUNTER"), &value);
                });
            }
            let result = invoke(&env, &id, "decode_error", Vec::new(&env));
            if scenario == "missing" {
                assert!(result.get("error").is_some());
            } else {
                let expected = if ["u128", "bool"].contains(&scenario) {
                    8u32
                } else {
                    0u32
                };
                assert_eq!(result, json!({"ok":sc(&env,expected.into_val(&env))}));
            }
            results.push(result);
        }
        assert_eq!(results[0], results[1], "{scenario}");
        rows.push(json!({"scenario":scenario,"original":results[0],"rebuilt":results[1]}));
    }
    std::fs::write(
        root.join("host-comparisons.json"),
        serde_json::to_string_pretty(&rows).unwrap(),
    )
    .unwrap();
}

#[test]
fn fresh_rebuilds_preserve_all_prior_sdk_scenarios() {
    compare_prior_in("sdk-complete-2026-11-07");
}
pub(super) fn compare_prior_in(evidence: &str) {
    for (name, scenarios) in [
        ("choose", &["normal"][..]),
        ("roundtrip", &["normal"][..]),
        ("byte", &["normal"][..]),
        ("sequence", &["normal"][..]),
        ("reject", &["failure"][..]),
        ("owner", &["typed", "wrong", "absent"][..]),
        ("flag", &["true", "false", "wrong", "absent"][..]),
    ] {
        super::sdk_improvements::compare_in(evidence, name, scenarios);
    }
    for (name, scenarios) in [
        ("masked", &["normal"][..]),
        ("bounded", &["normal"][..]),
        ("signed", &["normal"][..]),
        ("packed_stores", &["normal"][..]),
        ("reversed", &["normal", "wrong", "absent"][..]),
        ("negated", &["normal", "false", "absent"][..]),
        ("erase", &["normal", "absent"][..]),
        ("touch", &["normal", "invalid", "absent"][..]),
        ("same_address", &["normal"][..]),
    ] {
        super::sdk_pass2::compare_in(evidence, name, scenarios);
    }
    for (label, prefix, scenarios) in [
        ("forwarder", "c4c0d4750e24", &["normal", "denied"][..]),
        ("router", "c99539b023df", &["normal"][..]),
        ("initializer", "515e6582a312", &["normal"][..]),
        ("pool", "22dff7242d2b", &["normal"][..]),
        ("owner", "0f47726d71a4", &["normal", "denied"][..]),
        ("fees", "131db85e62b0", &["normal"][..]),
        ("registry", "84a88013828d", &["normal"][..]),
    ] {
        super::sdk_improvements_real::compare_in(evidence, label, prefix, scenarios);
    }
}

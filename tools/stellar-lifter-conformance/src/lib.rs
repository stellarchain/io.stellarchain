//! Differential tests run only in the local official Stellar host. No network I/O.
#[cfg(test)]
mod sdk_complete;
#[cfg(test)]
mod sdk_examples;
#[cfg(test)]
mod sdk_improvements;
#[cfg(test)]
mod sdk_improvements_real;
#[cfg(test)]
mod sdk_maps;
#[cfg(test)]
mod sdk_pass2;
#[cfg(test)]
mod sdk_randomized;
#[cfg(test)]
mod tests {
    use serde_json::{json, Value};
    use soroban_sdk::{
        contract, contractevent, contractimpl,
        testutils::{
            storage::{Instance as _, Persistent as _, Temporary as _},
            Address as _, EnvTestConfig,
        },
        xdr::ScVal,
        Address, Env, Error, IntoVal, Symbol, TryFromVal, Val, Vec,
    };

    #[contract]
    pub struct Farm;
    #[contractevent]
    pub struct Harvest {
        pub farmer: Address,
        pub pail: u32,
    }
    #[contractimpl]
    impl Farm {
        pub fn harvest(env: Env, farmer: Address, pail: u32) -> i128 {
            farmer.require_auth();
            Harvest { farmer, pail }.publish(&env);
            i128::from(pail) * 1000
        }
    }
    #[contract]
    pub struct Token;
    #[contractevent]
    pub struct Transfer {
        pub from: Address,
        pub to: Address,
        pub amount: i128,
    }
    #[contractimpl]
    impl Token {
        pub fn balance(env: Env, id: Address) -> i128 {
            env.storage()
                .persistent()
                .get(&id)
                .unwrap_or(1_000_000_i128)
        }
        pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            let a = Self::balance(env.clone(), from.clone());
            let b = Self::balance(env.clone(), to.clone());
            env.storage().persistent().set(&from, &(a - amount));
            env.storage().persistent().set(&to, &(b + amount));
            Transfer { from, to, amount }.publish(&env);
        }
    }
    #[contract]
    pub struct Pool;
    #[contractimpl]
    impl Pool {
        pub fn swap(
            _env: Env,
            _user: Address,
            _in_idx: u32,
            _out_idx: u32,
            in_amount: u128,
            _out_min: u128,
        ) -> u128 {
            in_amount * 2
        }
    }

    fn sc(env: &Env, value: Val) -> Value {
        serde_json::to_value(ScVal::try_from_val(env, &value).unwrap()).unwrap()
    }
    fn wasm(sample: &str, rebuilt: bool) -> std::vec::Vec<u8> {
        if rebuilt && sample == "amm-swap" {
            if let Some(path) = std::env::var_os("STELLAR_LIFT_AMM_WASM").filter(|p| !p.is_empty())
            {
                return std::fs::read(path).unwrap();
            }
        }
        let (folder_var, archived_folder, file) = if rebuilt {
            ("STELLAR_LIFT_ARTIFACT_DIR", "faithful", "rebuilt.wasm")
        } else {
            ("STELLAR_LIFT_INPUT_DIR", "2026-11-07", "original.wasm")
        };
        let root = std::env::var_os(folder_var)
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../docs/decompilation-roundtrip")
                    .join(archived_folder)
            });
        let path = root.join(sample).join(file);
        std::fs::read(&path)
            .unwrap_or_else(|error| panic!("Could not read {}: {error}", path.display()))
    }
    fn state(env: &Env, ids: &[Address]) -> Value {
        Value::Array(
            ids.iter()
                .map(|id| {
                    env.as_contract(id, || {
                        json!({
                            "persistent": sc(env, env.storage().persistent().all().into_val(env)),
                            "instance": sc(env, env.storage().instance().all().into_val(env)),
                            "temporary": sc(env, env.storage().temporary().all().into_val(env)),
                        })
                    })
                })
                .collect(),
        )
    }
    fn call(env: &Env, id: &Address, ids: &[Address], name: &str, args: Vec<Val>) -> Value {
        let result = env.try_invoke_contract::<Val, Error>(id, &Symbol::new(env, name), args);
        let value = match result {
            Ok(Ok(value)) => json!({ "ok": sc(env, value) }),
            other => json!({ "error": format!("{other:?}") }),
        };
        let snapshot = env.to_snapshot();
        let events: std::vec::Vec<_> = snapshot
            .events
            .0
            .into_iter()
            .filter(|e| e.event.type_ == soroban_sdk::xdr::ContractEventType::Contract)
            .collect();
        json!({ "result": value, "auth": snapshot.auth, "events": events, "state": state(env, ids) })
    }
    fn run(sample: &str, rebuilt: bool) -> Value {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
            ..Default::default()
        });
        // The farm fixture requires auth only in a nested invocation. Record
        // and compare that actual subtree rather than rejecting the setup.
        env.mock_all_auths_allowing_non_root_auth();
        let admin = Address::generate(&env);
        let user = Address::generate(&env);
        let farm = env.register(Farm, ());
        let token = env.register(Token, ());
        let pool = env.register(Pool, ());
        // Stellar derives this address from creator + salt, not the WASM hash.
        // Original and rebuilt therefore execute at exactly the same address.
        let deployer = env.deployer().with_address(admin.clone(), [0_u8; 32]);
        let id = deployer.deployed_address();
        let bytes = wasm(sample, rebuilt);
        // Upload and creation are separate transactions. Each retains the
        // protocol's default resource limits; no enlarged acceptance budget.
        env.cost_estimate().budget().reset_default();
        let hash = env
            .deployer()
            .upload_contract_wasm(soroban_sdk::Bytes::from_slice(&env, &bytes));
        let upload_cpu = env.cost_estimate().budget().cpu_instruction_cost();
        let upload_memory = env.cost_estimate().budget().memory_bytes_cost();
        env.cost_estimate().budget().reset_default();
        let executable = soroban_sdk::ContractExecutable::Wasm(hash);
        let deployed = if sample == "harvest" {
            deployer.deploy_contract(executable, (farm.clone(),))
        } else {
            deployer.deploy_contract(executable, ())
        };
        assert_eq!(id, deployed);
        let creation_cpu = env.cost_estimate().budget().cpu_instruction_cost();
        let creation_memory = env.cost_estimate().budget().memory_bytes_cost();
        if let Some(folder) = std::env::var_os("STELLAR_LIFT_EVIDENCE_DIR") {
            let folder = std::path::Path::new(&folder).join(sample);
            std::fs::create_dir_all(&folder).unwrap();
            let mode = if rebuilt { "rebuilt" } else { "original" };
            std::fs::write(
                folder.join(format!("{mode}-resources.json")),
                serde_json::to_string_pretty(&json!({
                    "upload": { "cpu": upload_cpu, "memory": upload_memory },
                    "creation": { "cpu": creation_cpu, "memory": creation_memory },
                    "separateTransactions": true,
                    "cpuLimitPerTransaction": 100_000_000,
                    "memoryLimitPerTransaction": 40 * 1024 * 1024
                }))
                .unwrap(),
            )
            .unwrap();
        }
        eprintln!(
            "{sample} rebuilt={rebuilt}: upload CPU {upload_cpu}, creation CPU {}",
            env.cost_estimate().budget().cpu_instruction_cost()
        );
        // Deployment authorization includes the intentionally different code
        // hash. Compare invocation auth in full, excluding only setup records.
        let setup_auth = env.to_snapshot().auth.0.len();
        env.mock_all_auths_allowing_non_root_auth();
        let ids = [id.clone(), farm.clone(), token.clone(), pool.clone()];
        let mut observations = std::vec![];
        let mut invoke = |name, args| observations.push(call(&env, &id, &ids, name, args));
        match sample {
            "harvest" => {
                invoke(
                    "harvest",
                    (user.clone(), Vec::from_array(&env, [1_u32, 2, 7])).into_val(&env),
                );
            }
            "yeet" => {
                invoke("init", (admin.clone(),).into_val(&env));
                invoke("update_admin", (user.clone(),).into_val(&env));
                invoke("init", (user.clone(),).into_val(&env)); // identical contract error / failed re-init
            }
            "swap" => {
                invoke("init", (admin.clone(),).into_val(&env));
                invoke(
                    "withdraw",
                    (user.clone(), token.clone(), 17_i128).into_val(&env),
                );
            }
            "swap-if" => {
                invoke(
                    "swap_if",
                    (
                        user.clone(),
                        token.clone(),
                        100_i128,
                        pool.clone(),
                        token.clone(),
                        0_u32,
                        1_u32,
                        17_u128,
                        0_u128,
                    )
                        .into_val(&env),
                );
                invoke(
                    "swap_if",
                    (
                        user.clone(),
                        token.clone(),
                        2_000_000_i128,
                        pool.clone(),
                        token.clone(),
                        0_u32,
                        1_u32,
                        17_u128,
                        0_u128,
                    )
                        .into_val(&env),
                );
            }
            "write-prices" => {
                invoke("init", (admin.clone(),).into_val(&env));
                invoke("unique_signer_threshold", ().into_val(&env));
                invoke(
                    "read_prices",
                    (Vec::<soroban_sdk::String>::new(&env),).into_val(&env),
                );
                invoke("change_owner", (user.clone(),).into_val(&env));
                invoke("accept_ownership", ().into_val(&env));
            }
            "amm-swap" => {
                invoke("version", ().into_val(&env));
                invoke("contract_name", ().into_val(&env));
                invoke("pool_type", ().into_val(&env));
            }
            _ => unreachable!(),
        }
        assert!(
            observations.iter().any(|o| o["result"].get("ok").is_some()),
            "{sample}: comparison never reaches a successful contract result: {observations:?}"
        );
        if sample == "harvest" {
            assert_eq!(
                observations[0]["result"]["ok"],
                sc(
                    &env,
                    Vec::from_array(&env, [1000_i128, 2000, 7000]).into_val(&env)
                )
            );
        }
        for observation in &mut observations {
            observation["auth"]
                .as_array_mut()
                .unwrap()
                .drain(..setup_auth);
        }
        Value::Array(observations)
    }
    macro_rules! differential {
        ($name:ident, $sample:literal) => {
            #[test]
            fn $name() {
                let original = run($sample, false);
                let rebuilt = run($sample, true);
                if let Some(folder) = std::env::var_os("STELLAR_LIFT_EVIDENCE_DIR") {
                    let folder = std::path::Path::new(&folder).join($sample);
                    std::fs::create_dir_all(&folder).unwrap();
                    std::fs::write(
                        folder.join("original-behavior.json"),
                        serde_json::to_string_pretty(&original).unwrap(),
                    )
                    .unwrap();
                    std::fs::write(
                        folder.join("rebuilt-behavior.json"),
                        serde_json::to_string_pretty(&rebuilt).unwrap(),
                    )
                    .unwrap();
                }
                assert_eq!(
                    original, rebuilt,
                    "{}: original/rebuilt contract behavior differs",
                    $sample
                );
            }
        };
    }
    differential!(harvest_cross_contract_calls, "harvest");
    differential!(yeet_admin_and_authorization, "yeet");
    differential!(swap_storage_and_transfer, "swap");
    differential!(conditional_swap_branches, "swap-if");
    differential!(prices_and_ownership, "write-prices");
    differential!(amm_constants_and_symbols, "amm-swap");

    #[test]
    fn malformed_host_memory_preserves_stellar_error_codes_and_valid_bytes() {
        let artifacts = std::env::var_os("STELLAR_LIFT_ARTIFACT_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../docs/decompilation-roundtrip/faithful")
            });
        let root = artifacts.join("fixtures/host-memory");
        let mut results = std::vec![];
        for file in ["original.wasm", "host_memory_fixture.wasm"] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
            });
            let bytes = std::fs::read(root.join(file)).unwrap();
            let id = env.register(bytes.as_slice(), ());
            let mut calls = std::vec![];
            for name in [
                "valid",
                "sparse",
                "sparse_unpack",
                "bad_pos_tag",
                "bad_len_tag",
                "oob",
                "zero_oob",
                "overflow",
                "nested_oob",
                "bad_map_first",
            ] {
                let result = call(&env, &id, &[], name, Vec::new(&env));
                calls.push((name.to_string(), result["result"].clone()));
            }
            results.push(calls);
        }
        assert!(results[0][..3].iter().all(|(_, r)| r.get("ok").is_some()));
        assert!(results[0][3..]
            .iter()
            .all(|(_, r)| r.get("error").is_some()));
        if let Some(folder) = std::env::var_os("STELLAR_LIFT_EVIDENCE_DIR") {
            let folder = std::path::Path::new(&folder).join("host-memory");
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::write(
                folder.join("results.json"),
                serde_json::to_string_pretty(&results).unwrap(),
            )
            .unwrap();
        }
        assert_eq!(
            results[0], results[1],
            "Host validation and error order are part of contract behavior"
        );
    }

    #[test]
    fn a_contract_without_memory_must_not_gain_a_successful_host_memory_read() {
        let artifacts = std::env::var_os("STELLAR_LIFT_ARTIFACT_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../docs/decompilation-roundtrip/faithful")
            });
        let root = artifacts.join("fixtures/no-memory");
        let mut results = std::vec![];
        for file in ["original.wasm", "no_memory_fixture.wasm"] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
            });
            let bytes = std::fs::read(root.join(file)).unwrap();
            let id = env.register(bytes.as_slice(), ());
            results.push(call(&env, &id, &[], "empty", Vec::new(&env))["result"].clone());
        }
        assert!(results[0].get("error").is_some());
        assert_eq!(
            results[0], results[1],
            "Missing original memory is an error even when the requested length is zero"
        );
    }

    #[test]
    fn unexported_memory_remains_inaccessible_to_the_stellar_host() {
        let artifacts = std::env::var_os("STELLAR_LIFT_ARTIFACT_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../docs/decompilation-roundtrip/faithful")
            });
        let root = artifacts.join("fixtures/hidden-memory");
        let mut results = std::vec![];
        for file in ["original.wasm", "hidden_memory_fixture.wasm"] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
            });
            let bytes = std::fs::read(root.join(file)).unwrap();
            let id = env.register(bytes.as_slice(), ());
            results.push(call(&env, &id, &[], "empty", Vec::new(&env))["result"].clone());
        }
        assert!(results[0].get("error").is_some());
        assert_eq!(results[0], results[1]);
    }

    #[test]
    fn stateless_contract_and_memory_named_function_remain_callable() {
        let artifacts = std::env::var_os("STELLAR_LIFT_ARTIFACT_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../docs/decompilation-roundtrip/faithful")
            });
        let root = artifacts.join("fixtures/reserved-export");
        for file in ["original.wasm", "reserved_export_fixture.wasm"] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
            });
            let bytes = std::fs::read(root.join(file)).unwrap();
            let id = env.register(bytes.as_slice(), ());
            let result =
                env.invoke_contract::<u32>(&id, &Symbol::new(&env, "memory"), Vec::new(&env));
            assert_eq!(result, 42);
        }
    }
}
#[cfg(test)]
mod sdk_artifacts;
#[cfg(test)]
mod sdk_authorization;
#[cfg(test)]
mod sdk_errors;
#[cfg(test)]
mod sdk_getters;
#[cfg(test)]
mod sdk_numeric;
#[cfg(test)]
mod sdk_records;

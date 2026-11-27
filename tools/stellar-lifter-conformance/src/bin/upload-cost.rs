//! Diagnostic only: measures upload cost independently of constructor resets.
use soroban_sdk::{testutils::EnvTestConfig, Bytes, Env};
fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).unwrap();
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.cost_estimate()
            .budget()
            .reset_limits(1_000_000_000, 1_000_000_000);
        env.deployer()
            .upload_contract_wasm(Bytes::from_slice(&env, &bytes));
        println!(
            "{}",
            serde_json::json!({"file":path,"bytes":bytes.len(),"uploadCpu":env.cost_estimate().budget().cpu_instruction_cost(),"uploadMemory":env.cost_estimate().budget().memory_bytes_cost(),"diagnosticOnly":true})
        );
    }
}

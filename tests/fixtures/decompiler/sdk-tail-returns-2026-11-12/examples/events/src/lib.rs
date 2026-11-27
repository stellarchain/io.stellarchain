// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, contract, contractevent, contractimpl, symbol_short};

#[contractevent(topics = ["COUNTER", "increment"], data_format = "single-value")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct IncrementEvent {
    pub count: u32,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    // Deployed interface docs (unverified author text):
    // | Increment increments an internal counter, and returns the value.
    pub fn increment(env: Env) -> u32 {
        let counter: u32 = env
            .storage()
            .instance()
            .get::<_, u32>(&symbol_short!("COUNTER"))
            .unwrap_or(0u32);
        let next_count = counter.checked_add(1u32).unwrap();
        env.storage().instance().set(&symbol_short!("COUNTER"), &next_count);
        IncrementEvent { count: next_count, }.publish(&env);
        next_count
    }
}

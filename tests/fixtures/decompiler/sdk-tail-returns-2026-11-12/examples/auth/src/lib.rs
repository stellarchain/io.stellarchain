// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Address, Env, contract, contractimpl, symbol_short};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    // Deployed interface docs (unverified author text):
    // | Increment increments a counter for the user, and returns the value.
    pub fn increment(env: Env, user: Address, value: u32) -> u32 {
        user.require_auth();
        let key = (symbol_short!("Counter"), user.clone());
        let count: u32 = env.storage().persistent().get::<_, u32>(&key).unwrap_or(0u32);
        let next_count = count.checked_add(value).unwrap();
        env.storage().persistent().set(&key, &next_count);
        next_count
    }
}

// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, IntoVal, Map, TryFromVal, Val, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn map_build(env: Env, count: u32) -> Map<Val, Val> {
        let record: Map<Val, Val> = {
            let values: [Val; 1] = [count.into_val(&env)];
            let object = soroban_sdk::EnvBase::map_new_from_slices(
                    &env,
                    &["count"],
                    &values,
                )
                .unwrap();
            Map::try_from_val(&env, &Val::from(object)).unwrap()
        };
        record
    }
}

// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{
    Address, Env, IntoVal, Map, TryFromVal, Val, contract, contractimpl, contracttype,
};

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Config {
    pub count: u32,
    pub owner: Address,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn struct_result(env: Env, count: u32, owner: Address) -> Config {
        let _: Map<Val, Val> = {
            let values: [Val; 2] = [count.into_val(&env), owner.into_val(&env)];
            let object = soroban_sdk::EnvBase::map_new_from_slices(
                    &env,
                    &["count", "owner"],
                    &values,
                )
                .unwrap();
            Map::try_from_val(&env, &Val::from(object)).unwrap()
        };
        Config {
            count: count,
            owner: owner,
        }
    }
}

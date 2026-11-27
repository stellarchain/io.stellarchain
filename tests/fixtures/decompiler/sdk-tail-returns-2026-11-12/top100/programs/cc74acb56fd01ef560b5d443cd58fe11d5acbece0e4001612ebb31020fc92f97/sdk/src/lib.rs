// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Address, Env, TryFromVal, Val, contract, contractimpl, symbol_short};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn set_owner(env: Env, owner: Address) {
        let owner_key = (symbol_short!("Owner"),);
        let has_owner: bool = env.storage().instance().has(&owner_key);
        if !has_owner {
            panic!();
        }
        let stored_owner: Address = env.storage().instance().get::<_, Address>(&owner_key).unwrap();
        stored_owner.require_auth();
        env.storage().instance().set(&owner_key, &owner);
    }

    pub fn increase_instant_ttl(env: Env) {
        let owner_key = (symbol_short!("Owner"),);
        let has_owner: bool = env.storage().instance().has(&owner_key);
        if !has_owner {
            panic!();
        }
        let owner: Address = env.storage().instance().get::<_, Address>(&owner_key).unwrap();
        owner.require_auth();
        env.storage().instance().extend_ttl(2_073_600, 1_728_000);
    }

    pub fn get_owner(env: Env) -> Address {
        let owner_key = (symbol_short!("Owner"),);
        let has_owner: bool = env.storage().instance().has(&owner_key);
        if !has_owner {
            panic!();
        }
        let owner_value: Val = env.storage().instance().get::<_, Val>(&owner_key).unwrap();
        if !Address::try_from_val(&env, &owner_value).is_ok() {
            panic!()
        }
        Address::try_from_val(&env, &owner_value).unwrap()
    }
}

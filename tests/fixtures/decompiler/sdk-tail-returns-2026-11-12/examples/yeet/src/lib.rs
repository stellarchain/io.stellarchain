// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Address, Env, Val, contract, contractimpl, symbol_short};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn init(env: Env, admin: Address) {
        if env.storage().instance().has(&symbol_short!("ADMIN")) {
            let _: Val = env.storage().instance().get::<_, Val>(&symbol_short!("ADMIN")).unwrap();
            panic!()
        }
        env.storage().instance().set(&symbol_short!("ADMIN"), &admin);
    }

    pub fn update_admin(env: Env, new_admin: Address) {
        if !env.storage().instance().has(&symbol_short!("ADMIN")) {
            panic!()
        }
        let stored_admin: Address = env
            .storage()
            .instance()
            .get::<_, Address>(&symbol_short!("ADMIN"))
            .unwrap();
        stored_admin.require_auth();
        env.storage().instance().set(&symbol_short!("ADMIN"), &new_admin);
    }
}

// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, Map, Val, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn map_field(env: Env, record: Map<Val, Val>) -> Val {
        let unpacked: [Val; 1] = {
            let mut fields = [Val::from(Val::VOID); 1];
            soroban_sdk::EnvBase::map_unpack_to_slice(
                    &env,
                    record.to_object(),
                    &["count"],
                    &mut fields,
                )
                .unwrap();
            fields
        };
        unpacked[0]
    }
}

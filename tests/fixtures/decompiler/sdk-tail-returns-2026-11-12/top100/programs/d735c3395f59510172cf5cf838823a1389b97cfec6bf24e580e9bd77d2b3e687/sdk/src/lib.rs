// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{
    Address, Env, Map, String, Symbol, TryFromVal, Val, Vec, contract, contractimpl,
    symbol_short,
};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn name(env: Env) -> String {
        if !env.storage().instance().has(&symbol_short!("METADATA")) {
            panic!()
        }
        let metadata: RecoveredMetadata = env
            .storage()
            .instance()
            .get::<_, RecoveredMetadata>(&symbol_short!("METADATA"))
            .unwrap();
        metadata.name
    }

    pub fn symbol(env: Env) -> String {
        if !env.storage().instance().has(&symbol_short!("METADATA")) {
            panic!()
        }
        let metadata: RecoveredMetadata = env
            .storage()
            .instance()
            .get::<_, RecoveredMetadata>(&symbol_short!("METADATA"))
            .unwrap();
        metadata.symbol
    }

    pub fn decimals(env: Env) -> u32 {
        if !env.storage().instance().has(&symbol_short!("METADATA")) {
            panic!()
        }
        let metadata: RecoveredMetadata = env
            .storage()
            .instance()
            .get::<_, RecoveredMetadata>(&symbol_short!("METADATA"))
            .unwrap();
        metadata.decimal
    }

    pub fn get_controller(env: Env) -> Address {
        let controller_key: Vec<Symbol> = Vec::from_array(&env, [Symbol::new(&env, "Controller")]);
        if !env.storage().instance().has(&controller_key) {
            panic!()
        }
        let controller_value: Val = env
            .storage()
            .instance()
            .get::<_, Val>(&controller_key)
            .unwrap();
        if !Address::try_from_val(&env, &controller_value).is_ok() {
            panic!()
        }
        Address::try_from_val(&env, &controller_value).unwrap()
    }

    pub fn set_controller(env: Env, manager: Address) {
        let controller_key: Vec<Symbol> = Vec::from_array(&env, [Symbol::new(&env, "Controller")]);
        if !env.storage().instance().has(&controller_key) {
            panic!()
        }
        let controller: Address = env
            .storage()
            .instance()
            .get::<_, Address>(&controller_key)
            .unwrap();
        controller.require_auth();
        env.storage().instance().extend_ttl(518_400, 535_680);
        let controller_key_2: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "Controller")],
        );
        env.storage().instance().set(&controller_key_2, &manager);
    }
}

/// Inferred storage record; field names and strict decoding are recovered from WASM.
struct RecoveredMetadata {
    decimal: u32,
    name: String,
    symbol: String,
}

impl soroban_sdk::TryFromVal<soroban_sdk::Env, Val> for RecoveredMetadata {
    type Error = soroban_sdk::ConversionError;

    fn try_from_val(env: &soroban_sdk::Env, value: &Val) -> Result<Self, Self::Error> {
        let map = Map::<Val, Val>::try_from_val(env, value)?;
        let mut fields: [Val; 3] = [Val::from(Val::VOID); 3];
        soroban_sdk::EnvBase::map_unpack_to_slice(
                env,
                map.to_object(),
                &["decimal", "name", "symbol"],
                &mut fields,
            )
            .unwrap();
        Ok(Self {
            decimal: u32::try_from_val(env, &fields[0])?,
            name: String::try_from_val(env, &fields[1])?,
            symbol: String::try_from_val(env, &fields[2])?,
        })
    }
}

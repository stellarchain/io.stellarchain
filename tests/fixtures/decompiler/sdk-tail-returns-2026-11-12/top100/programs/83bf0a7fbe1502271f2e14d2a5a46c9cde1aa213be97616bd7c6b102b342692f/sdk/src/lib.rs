// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{
    Address, Env, IntoVal, Map, String, TryFromVal, Val, contract, contracterror,
    contractimpl, symbol_short,
};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum OwnableError {
    OwnerNotSet = 1220,
    TransferInProgress = 1221,
    OwnerAlreadySet = 1222,
}

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum FungibleTokenError {
    InsufficientBalance = 100,
    InsufficientAllowance = 101,
    InvalidLiveUntilLedger = 102,
    LessThanZero = 103,
    MathOverflow = 104,
    UnsetMetadata = 105,
    ExceededCap = 106,
    InvalidCap = 107,
    CapNotSet = 108,
    SACNotSet = 109,
    SACAddressMismatch = 110,
    SACMissingFnParam = 111,
    SACInvalidFnParam = 112,
    UserNotAllowed = 113,
    UserBlocked = 114,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn name(env: Env) -> String {
        let has_metadata: bool = env.storage().instance().has(&symbol_short!("METADATA"));
        if !has_metadata {
            env.panic_with_error(FungibleTokenError::UnsetMetadata)
        }
        let metadata: RecoveredMetadata = env
            .storage()
            .instance()
            .get::<_, RecoveredMetadata>(&symbol_short!("METADATA"))
            .unwrap();
        metadata.name
    }

    pub fn symbol(env: Env) -> String {
        let has_metadata: bool = env.storage().instance().has(&symbol_short!("METADATA"));
        if !has_metadata {
            env.panic_with_error(FungibleTokenError::UnsetMetadata)
        }
        let metadata: RecoveredMetadata = env
            .storage()
            .instance()
            .get::<_, RecoveredMetadata>(&symbol_short!("METADATA"))
            .unwrap();
        metadata.symbol
    }

    pub fn decimals(env: Env) -> u32 {
        let has_metadata: bool = env.storage().instance().has(&symbol_short!("METADATA"));
        if !has_metadata {
            env.panic_with_error(FungibleTokenError::UnsetMetadata)
        }
        let metadata: RecoveredMetadata = env
            .storage()
            .instance()
            .get::<_, RecoveredMetadata>(&symbol_short!("METADATA"))
            .unwrap();
        metadata.decimals
    }

    pub fn __constructor(env: Env, owner: Address, name: String, symbol: String, decimals: u32) {
        let record: Map<Val, Val> = {
            let values: [Val; 3] = [
                decimals.into_val(&env),
                name.into_val(&env),
                symbol.into_val(&env),
            ];
            let object = soroban_sdk::EnvBase::map_new_from_slices(
                    &env,
                    &["decimals", "name", "symbol"],
                    &values,
                )
                .unwrap();
            Map::try_from_val(&env, &Val::from(object)).unwrap()
        };
        env.storage().instance().set(&symbol_short!("METADATA"), &record.clone());
        let owner_key = (symbol_short!("Owner"),);
        if env.storage().instance().has(&owner_key) {
            env.panic_with_error(OwnableError::OwnerAlreadySet)
        }
        env.storage().instance().set(&owner_key, &owner);
    }

    // Deployed interface docs (unverified author text):
    // | Set the redemption (redemption contract).
    // |
    // | # Arguments
    // |
    // | * `redemption` - The address of the redemption contract.
    // |
    pub fn set_redemption(env: Env, redemption: Address) {
        let owner_key = (symbol_short!("Owner"),);
        let has_owner: bool = env.storage().instance().has(&owner_key);
        if !has_owner {
            env.panic_with_error(OwnableError::OwnerNotSet)
        }
        let owner: Address = env.storage().instance().get::<_, Address>(&owner_key).unwrap();
        owner.require_auth();
        env.storage().instance().set(&symbol_short!("REDEMP"), &redemption);
    }

    // Deployed interface docs (unverified author text):
    // | Set the permission manager (central role management authority).
    // |
    // | # Arguments
    // |
    // | * `permission_manager` - The address of the permission manager.
    // |
    pub fn set_permission_manager(env: Env, permission_manager: Address) {
        let owner_key = (symbol_short!("Owner"),);
        let has_owner: bool = env.storage().instance().has(&owner_key);
        if !has_owner {
            env.panic_with_error(OwnableError::OwnerNotSet)
        }
        let owner: Address = env.storage().instance().get::<_, Address>(&owner_key).unwrap();
        owner.require_auth();
        env.storage().instance().set(&symbol_short!("PERM"), &permission_manager);
    }
}

/// Inferred storage record; field names and strict decoding are recovered from WASM.
struct RecoveredMetadata {
    decimals: u32,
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
                &["decimals", "name", "symbol"],
                &mut fields,
            )
            .unwrap();
        Ok(Self {
            decimals: u32::try_from_val(env, &fields[0])?,
            name: String::try_from_val(env, &fields[1])?,
            symbol: String::try_from_val(env, &fields[2])?,
        })
    }
}

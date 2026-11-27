// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{
    Address, Env, Error, Map, Symbol, Val, Vec, contract, contracterror, contractimpl,
    symbol_short,
};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum LiquidityPoolError {
    AlreadyInitialized = 201,
    PlaneAlreadyInitialized = 202,
    RewardsAlreadyInitialized = 203,
    InvariantDoesNotHold = 204,
    PoolDepositKilled = 205,
    PoolSwapKilled = 206,
    PoolClaimKilled = 207,
    FutureShareIdNotSet = 208,
    MaxIterationsReached = 209,
    ZeroTokenNotAllowed = 210,
    UnsupportedTokenDecimals = 211,
    RampTooEarly = 2902,
    RampTimeLessThanMinimum = 2903,
    RampOverMax = 2904,
    RampTooFast = 2905,
    AnotherActionActive = 2906,
    NoActionActive = 2907,
    ActionNotReadyYet = 2908,
}

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum AccessControlError {
    RoleNotFound = 101,
    Unauthorized = 102,
    AdminAlreadySet = 103,
    BadRoleUsage = 104,
    AnotherActionActive = 2906,
    NoActionActive = 2907,
    ActionNotReadyYet = 2908,
}

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum StorageError {
    AlreadyInitialized = 201,
    ValueNotInitialized = 501,
    ValueMissing = 502,
    ValueConversionError = 503,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn version(env: Env) -> u32 {
        220u32
    }

    pub fn share_id(env: Env) -> Address {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let token_share_key: Vec<Symbol> = Vec::from_array(&env, [Symbol::new(&env, "TokenShare")]);
        if !env.storage().instance().has(&token_share_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, Address>(&token_share_key).unwrap()
    }

    pub fn contract_name(env: Env) -> Symbol {
        let text: Symbol = Symbol::new(&env, "StableswapLiquidityPool");
        text
    }

    pub fn get_pools_plane(env: Env) -> Address {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let plane_key = (symbol_short!("Plane"),);
        if !env.storage().instance().has(&plane_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, Address>(&plane_key).unwrap()
    }

    pub fn get_user_shares(env: Env, user: Address) -> u128 {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let token_share_key: Vec<Symbol> = Vec::from_array(&env, [Symbol::new(&env, "TokenShare")]);
        if !env.storage().instance().has(&token_share_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        let token_share: Address = env
            .storage()
            .instance()
            .get::<_, Address>(&token_share_key)
            .unwrap();
        let values_2: Vec<Address> = Vec::from_array(&env, [user.clone()]);
        let balance: i128 = env.invoke_contract(
            &token_share.clone(),
            &symbol_short!("balance"),
            values_2.to_vals(),
        );
        let amount: u128 = ((((balance >> 64) as i64) as u128) << 64)
            | ((balance as u64) as u128);
        amount
    }

    pub fn set_pools_plane(env: Env, admin: Address, plane: Address) {
        admin.require_auth();
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let admin_key = (symbol_short!("Admin"),);
        if !env.storage().instance().has(&admin_key) {
            env.panic_with_error(AccessControlError::Unauthorized)
        }
        let stored_admin: Address = env.storage().instance().get::<_, Address>(&admin_key).unwrap();
        if admin != stored_admin.clone() {
            env.panic_with_error(AccessControlError::Unauthorized)
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let plane_key = (symbol_short!("Plane"),);
        env.storage().instance().set(&plane_key, &plane);
    }

    pub fn get_fee_fraction(env: Env) -> u32 {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let fee_key = (symbol_short!("Fee"),);
        if !env.storage().instance().has(&fee_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, u32>(&fee_key).unwrap()
    }

    pub fn get_total_shares(env: Env) -> u128 {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let total_shares_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "TotalShares")],
        );
        if env.storage().instance().has(&total_shares_key) {
            env.storage().instance().get::<_, u128>(&total_shares_key).unwrap()
        } else {
            0u128
        }
    }

    pub fn init_pools_plane(env: Env, plane: Address) {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let plane_key = (symbol_short!("Plane"),);
        let has_plane: bool = env.storage().instance().has(&plane_key);
        if has_plane {
            env.panic_with_error(LiquidityPoolError::PlaneAlreadyInitialized)
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        env.storage().instance().set(&plane_key, &plane);
    }

    pub fn init_config_storage(env: Env, admin: Address, config_storage: Address) {
        admin.require_auth();
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let admin_key = (symbol_short!("Admin"),);
        if !env.storage().instance().has(&admin_key) {
            env.panic_with_error(AccessControlError::Unauthorized)
        }
        let stored_admin: Address = env.storage().instance().get::<_, Address>(&admin_key).unwrap();
        if admin != stored_admin.clone() {
            env.panic_with_error(AccessControlError::Unauthorized)
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let config_storage_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "ConfigStorage")],
        );
        let has_config_storage: bool = env.storage().instance().has(&config_storage_key);
        if has_config_storage {
            env.panic_with_error(Error::from_contract_error(201u32))
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let config_storage_key_2: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "ConfigStorage")],
        );
        env.storage().instance().set(&config_storage_key_2, &config_storage);
    }

    pub fn get_reward_destination(env: Env) -> Address {
        let contract_address: Address = env.current_contract_address();
        contract_address
    }

    pub fn initialize_boost_config(
        env: Env,
        reward_boost_token: Address,
        reward_boost_feed: Address,
    ) {
        let _: Map<Val, Val> = Map::new(&env);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_boost_token_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardBoostToken")],
        );
        let has_reward_boost_token: bool = env.storage().instance().has(&reward_boost_token_key);
        if has_reward_boost_token {
            env.panic_with_error(LiquidityPoolError::RewardsAlreadyInitialized)
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_boost_token_key_2: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardBoostToken")],
        );
        env.storage().instance().set(&reward_boost_token_key_2, &reward_boost_token);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_boost_feed_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardBoostFeed")],
        );
        env.storage().instance().set(&reward_boost_feed_key, &reward_boost_feed);
    }

    pub fn set_reward_boost_config(
        env: Env,
        admin: Address,
        reward_boost_token: Address,
        reward_boost_feed: Address,
    ) {
        admin.require_auth();
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let admin_key = (symbol_short!("Admin"),);
        if !env.storage().instance().has(&admin_key) {
            env.panic_with_error(AccessControlError::Unauthorized)
        }
        let stored_admin: Address = env.storage().instance().get::<_, Address>(&admin_key).unwrap();
        if admin != stored_admin.clone() {
            env.panic_with_error(AccessControlError::Unauthorized)
        }
        let _: Map<Val, Val> = Map::new(&env);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_boost_token_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardBoostToken")],
        );
        env.storage().instance().set(&reward_boost_token_key, &reward_boost_token);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_boost_feed_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardBoostFeed")],
        );
        env.storage().instance().set(&reward_boost_feed_key, &reward_boost_feed);
    }

    pub fn get_protocol_fee_fraction(env: Env) -> u32 {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let protocol_fee_fraction_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "ProtocolFeeFraction")],
        );
        env.storage().instance().get::<_, u32>(&protocol_fee_fraction_key).unwrap_or(0u32)
    }

    pub fn get_total_excluded_shares(env: Env) -> u128 {
        let _: Map<Val, Val> = Map::new(&env);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let excluded_shares_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "ExcludedShares")],
        );
        if env.storage().instance().has(&excluded_shares_key) {
            env.storage().instance().get::<_, u128>(&excluded_shares_key).unwrap()
        } else {
            0u128
        }
    }

    pub fn initialize_rewards_config(env: Env, reward_token: Address) {
        let _: Map<Val, Val> = Map::new(&env);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_token_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardToken")],
        );
        let has_reward_token: bool = env.storage().instance().has(&reward_token_key);
        if has_reward_token {
            env.panic_with_error(LiquidityPoolError::RewardsAlreadyInitialized)
        }
        let _: Map<Val, Val> = Map::new(&env);
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let reward_token_key_2: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RewardToken")],
        );
        env.storage().instance().set(&reward_token_key_2, &reward_token);
    }

    pub fn get_reserved_other_rid_balance(env: Env) -> u128 {
        0u128
    }
}

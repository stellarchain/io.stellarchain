// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{
    Address, Env, Map, String, Symbol, TryFromVal, Val, Vec, contract, contracterror,
    contractimpl, symbol_short,
};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum ContractError {
    NotInitialized = 100,
    InvalidRatio = 101,
    StrategyDoesNotSupportAsset = 102,
    NoAssetAllocation = 103,
    RolesIncomplete = 104,
    MetadataIncomplete = 105,
    MaximumFeeExceeded = 106,
    DuplicatedAsset = 107,
    DuplicatedStrategy = 108,
    AmountNotAllowed = 110,
    InsufficientBalance = 111,
    WrongAmountsLength = 112,
    WrongLockedFees = 113,
    InsufficientManagedFunds = 114,
    MissingInstructionData = 115,
    UnsupportedAsset = 116,
    InsufficientAmount = 117,
    NoOptimalAmounts = 118,
    WrongInvestmentLength = 119,
    WrongAssetAddress = 122,
    WrongStrategiesLength = 123,
    AmountOverTotalSupply = 124,
    NoInstructions = 125,
    NotUpgradable = 126,
    UnwindMoreThanAvailable = 128,
    InsufficientFeesToRelease = 129,
    ArithmeticError = 120,
    Overflow = 121,
    Underflow = 127,
    Unauthorized = 130,
    RoleNotFound = 131,
    ManagerNotInQueue = 132,
    SetManagerBeforeTime = 133,
    QueueEmpty = 134,
    StrategyNotFound = 140,
    StrategyPausedOrNotFound = 141,
    StrategyWithdrawError = 142,
    StrategyInvestError = 143,
    StrategyPaused = 144,
    AssetNotFound = 150,
    NoAssetsProvided = 151,
    InsufficientOutputAmount = 160,
    ExcessiveInputAmount = 161,
    InvalidFeeBps = 162,
    LibrarySortIdenticalTokens = 190,
    SoroswapRouterError = 200,
    SwapExactInError = 201,
    SwapExactOutError = 202,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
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

    // Deployed interface docs (unverified author text):
    // | Retrieves the current fee receiver address for the vault.
    // |
    // | # Arguments:
    // | * `e` - The environment.
    // |
    // | # Returns:
    // | * `Result<Address, ContractError>` - The fee receiver address if successful, otherwise returns a ContractError.
    pub fn get_fee_receiver(env: Env) -> Result<Address, ContractError> {
        env.storage().instance().extend_ttl(501_120, 518_400);
        let vault_fee_receiver_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "VaultFeeReceiver")],
        );
        if env.storage().instance().has(&vault_fee_receiver_key) {
            let vault_fee_receiver: Address = env
                .storage()
                .instance()
                .get::<_, Address>(&vault_fee_receiver_key)
                .unwrap();
            Ok(vault_fee_receiver.clone())
        } else {
            Err(ContractError::RoleNotFound)
        }
    }

    // Deployed interface docs (unverified author text):
    // | Retrieves the current manager address for the vault.
    // |
    // | # Arguments:
    // | * `e` - The environment.
    // |
    // | # Returns:
    // | * `Result<Address, ContractError>` - The manager address if successful, otherwise returns a ContractError.
    pub fn get_manager(env: Env) -> Result<Address, ContractError> {
        env.storage().instance().extend_ttl(501_120, 518_400);
        let manager_key = (symbol_short!("Manager"),);
        if env.storage().instance().has(&manager_key) {
            let manager: Address = env
                .storage()
                .instance()
                .get::<_, Address>(&manager_key)
                .unwrap();
            Ok(manager.clone())
        } else {
            Err(ContractError::RoleNotFound)
        }
    }

    // Deployed interface docs (unverified author text):
    // | Retrieves the current emergency manager address for the vault.
    // |
    // | # Arguments:
    // | * `e` - The environment.
    // |
    // | # Returns:
    // | * `Result<Address, ContractError>` - The emergency manager address if successful, otherwise returns a ContractError.
    pub fn get_emergency_manager(env: Env) -> Result<Address, ContractError> {
        env.storage().instance().extend_ttl(501_120, 518_400);
        let emergency_manager_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "EmergencyManager")],
        );
        if env.storage().instance().has(&emergency_manager_key) {
            let emergency_manager: Address = env
                .storage()
                .instance()
                .get::<_, Address>(&emergency_manager_key)
                .unwrap();
            Ok(emergency_manager.clone())
        } else {
            Err(ContractError::RoleNotFound)
        }
    }

    // Deployed interface docs (unverified author text):
    // | Retrieves the current rebalance manager address for the vault.
    // |
    // | # Arguments:
    // | * `e` - The environment.
    // |
    // | # Returns:
    // | * `Result<Address, ContractError>` - The rebalance manager address if successful, otherwise returns a ContractError.
    pub fn get_rebalance_manager(env: Env) -> Result<Address, ContractError> {
        env.storage().instance().extend_ttl(501_120, 518_400);
        let rebalance_manager_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "RebalanceManager")],
        );
        if env.storage().instance().has(&rebalance_manager_key) {
            let rebalance_manager: Address = env
                .storage()
                .instance()
                .get::<_, Address>(&rebalance_manager_key)
                .unwrap();
            Ok(rebalance_manager.clone())
        } else {
            Err(ContractError::RoleNotFound)
        }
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

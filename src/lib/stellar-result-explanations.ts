// Exact result names emitted by Stellar SDK's transaction XDR decoder.
const invalidPayment = "The payment parameters are invalid.";
const paymentFunds = "The sending account does not have enough available funds for the payment.";
const senderTrust = "The sending account has no trustline for the asset it would send.";
const senderAuthorization = "The sending account is not authorized to send this asset.";
const missingDestination = "The destination account does not exist.";
const recipientTrust = "The receiving account has no trustline for the asset it would receive.";
const recipientAuthorization = "The receiving account is not authorized to receive this asset.";
const recipientLimit = "Receiving this amount would exceed the receiving account’s trustline limit.";
const noIssuer = "The asset issuer account does not exist.";
const pathIssuer = "An asset issuer on the payment path does not exist.";
const pathLiquidity = "The payment could not find enough liquidity along the specified path.";
const pathCrossSelf = "The payment would have to trade against one of the sending account’s own offers.";
const selfTrust = "An account cannot open or authorize a trustline to its own asset.";
const trustlineMissing = "The specified trustline does not exist.";
const revokeTrust = "The issuer’s settings prevent it from revoking this trustline’s authorization.";
const revokeReserve = "There is not enough available XLM reserve to revoke authorization and create the required claimable balances.";
const invalidOffer = "The offer parameters are invalid.";
const sellTrust = "The account has no trustline for the asset it would sell.";
const buyTrust = "The account has no trustline for the asset it would buy.";
const sellAuthorization = "The account is not authorized to sell this asset.";
const buyAuthorization = "The account is not authorized to buy this asset.";
const offerLimit = "The trustline limit leaves too little room for the asset the offer would buy.";
const offerFunds = "The account does not have enough available funds for the asset the offer would sell.";
const offerCrossSelf = "The offer would trade against another offer from the same account.";
const sellIssuer = "The issuer of the asset the offer would sell does not exist.";
const buyIssuer = "The issuer of the asset the offer would buy does not exist.";
const offerMissing = "The offer being updated or removed does not exist.";
const offerReserve = "There is not enough available XLM to cover the reserve for the offer.";
const poolTrust = "The account is missing a trustline required for this liquidity pool operation.";
const poolFrozen = "A trustline for one of the pool assets is frozen.";
const claimableBalanceMissing = "The specified claimable balance does not exist.";
const resourceLimit = "The operation exceeded its Soroban resource limits.";
const refundableFee = "The refundable portion of the Soroban fee did not cover the operation’s costs.";

const failures: Readonly<Record<string, string>> = {
  txFailed: "One or more operations failed.",
  txTooEarly: "The transaction was processed before its allowed time or ledger window.",
  txTooLate: "The transaction’s allowed time or ledger window had ended.",
  txMissingOperation: "The transaction contains no operations.",
  txBadSeq: "The transaction’s sequence number did not meet the source account’s sequence requirements.",
  txBadAuth: "The transaction did not meet the required signature rules.",
  txInsufficientBalance: "Paying the transaction fee would leave the fee-paying account below its minimum XLM reserve.",
  txNoAccount: "The transaction’s source account does not exist.",
  txInsufficientFee: "The offered fee was below the required transaction fee.",
  txBadAuthExtra: "The transaction included a signature that was not used for authorization.",
  txInternalError: "Stellar reported an internal error while processing the transaction.",
  txNotSupported: "The network does not support this transaction type.",
  txFeeBumpInnerFailed: "The transaction inside the fee bump failed.",
  txBadSponsorship: "A reserve sponsorship started in the transaction was left open.",
  txBadMinSeqAgeOrGap: "The minimum time or ledger gap since the source sequence changed had not elapsed.",
  txMalformed: "The transaction contains an invalid precondition or is otherwise malformed.",
  txSorobanInvalid: "The transaction did not meet Soroban’s transaction requirements.",
  txFrozenKeyAccessed: "The transaction referenced a frozen ledger entry.",

  opBadAuth: "The operation did not meet its source account’s signature requirements.",
  opNoAccount: "The operation’s source account does not exist.",
  opNotSupported: "The network does not support this operation.",
  opTooManySubentries: "The account has reached its limit for attached entries, such as trustlines or offers.",
  opExceededWorkLimit: "The operation required more processing work than the protocol allows.",
  opTooManySponsoring: "The sponsoring account has reached its limit for sponsored entries.",

  createAccountMalformed: "The new account address or starting balance is invalid.",
  createAccountUnderfunded: "The funding account does not have enough available XLM to provide the starting balance.",
  createAccountLowReserve: "The account could not be created because the minimum XLM reserve was not covered.",
  createAccountAlreadyExist: "The destination account already exists.",
  accountMergeMalformed: "An account cannot merge into itself.",
  accountMergeNoAccount: missingDestination,
  accountMergeImmutableSet: "The source account is marked immutable and cannot be merged.",
  accountMergeHasSubEntries: "The source account still has ledger entries such as trustlines or offers.",
  accountMergeSeqnumTooFar: "The source account’s sequence number is above the limit for a merge.",
  accountMergeDestFull: "The destination account cannot hold the XLM balance that would be transferred.",
  accountMergeIsSponsor: "The source account is still sponsoring ledger entries.",
  setOptionsLowReserve: "There is not enough available XLM to cover the reserve for the new signer.",
  setOptionsTooManySigners: "The account already has the maximum number of signers.",
  setOptionsBadFlags: "The requested account flags are invalid on their own or in combination.",
  setOptionsInvalidInflation: "The specified inflation destination is invalid.",
  setOptionsCantChange: "The account has made its authorization flags immutable.",
  setOptionsUnknownFlag: "One of the specified account flags is unknown.",
  setOptionsThresholdOutOfRange: "A signer weight or signature threshold is outside its valid range.",
  setOptionsBadSigner: "The specified signer is invalid.",
  setOptionsInvalidHomeDomain: "The specified home domain is invalid.",
  setOptionsAuthRevocableRequired: "Clawback requires authorization to remain revocable.",
  manageDataNotSupportedYet: "The active network protocol does not support account data entries.",
  manageDataNameNotFound: "The account data entry being removed does not exist.",
  manageDataLowReserve: "There is not enough available XLM to cover the reserve for a new account data entry.",
  manageDataInvalidName: "The specified account data name is invalid.",
  bumpSequenceBadSeq: "The requested sequence number is outside the valid range.",
  inflationNotTime: "The ledger was not eligible to run an inflation payout.",

  paymentMalformed: invalidPayment,
  paymentUnderfunded: paymentFunds,
  paymentSrcNoTrust: senderTrust,
  paymentSrcNotAuthorized: senderAuthorization,
  paymentNoDestination: missingDestination,
  paymentNoTrust: recipientTrust,
  paymentNotAuthorized: recipientAuthorization,
  paymentLineFull: recipientLimit,
  paymentNoIssuer: noIssuer,
  pathPaymentStrictSendMalformed: invalidPayment,
  pathPaymentStrictSendUnderfunded: paymentFunds,
  pathPaymentStrictSendSrcNoTrust: senderTrust,
  pathPaymentStrictSendSrcNotAuthorized: senderAuthorization,
  pathPaymentStrictSendNoDestination: missingDestination,
  pathPaymentStrictSendNoTrust: recipientTrust,
  pathPaymentStrictSendNotAuthorized: recipientAuthorization,
  pathPaymentStrictSendLineFull: recipientLimit,
  pathPaymentStrictSendNoIssuer: pathIssuer,
  pathPaymentStrictSendTooFewOffers: pathLiquidity,
  pathPaymentStrictSendOfferCrossSelf: pathCrossSelf,
  pathPaymentStrictSendUnderDestmin: "The path would deliver less than the recipient’s specified minimum.",
  pathPaymentStrictReceiveMalformed: invalidPayment,
  pathPaymentStrictReceiveUnderfunded: paymentFunds,
  pathPaymentStrictReceiveSrcNoTrust: senderTrust,
  pathPaymentStrictReceiveSrcNotAuthorized: senderAuthorization,
  pathPaymentStrictReceiveNoDestination: missingDestination,
  pathPaymentStrictReceiveNoTrust: recipientTrust,
  pathPaymentStrictReceiveNotAuthorized: recipientAuthorization,
  pathPaymentStrictReceiveLineFull: recipientLimit,
  pathPaymentStrictReceiveNoIssuer: pathIssuer,
  pathPaymentStrictReceiveTooFewOffers: pathLiquidity,
  pathPaymentStrictReceiveOfferCrossSelf: pathCrossSelf,
  pathPaymentStrictReceiveOverSendmax: "The path would cost more than the specified send limit.",

  changeTrustMalformed: "The asset or trustline parameters are invalid.",
  changeTrustNoIssuer: noIssuer,
  changeTrustInvalidLimit: "The requested trustline limit is invalid for its balance or liabilities.",
  changeTrustLowReserve: "There is not enough available XLM to cover the reserve for the new trustline.",
  changeTrustSelfNotAllowed: selfTrust,
  changeTrustTrustLineMissing: "An asset trustline required by the liquidity pool is missing.",
  changeTrustCannotDelete: "A liquidity pool still uses this asset trustline, so it cannot be removed.",
  changeTrustNotAuthMaintainLiabilities: "An asset trustline required by the liquidity pool lacks authorization to maintain liabilities.",
  allowTrustMalformed: "The trustline authorization parameters are invalid.",
  allowTrustNoTrustLine: trustlineMissing,
  allowTrustTrustNotRequired: "The asset issuer has not enabled required authorization for this asset.",
  allowTrustCantRevoke: revokeTrust,
  allowTrustSelfNotAllowed: selfTrust,
  allowTrustLowReserve: revokeReserve,
  setTrustLineFlagsMalformed: "The trustline flag parameters are invalid.",
  setTrustLineFlagsNoTrustLine: trustlineMissing,
  setTrustLineFlagsCantRevoke: revokeTrust,
  setTrustLineFlagsInvalidState: "The requested change would leave incompatible trustline flags set.",
  setTrustLineFlagsLowReserve: revokeReserve,

  manageBuyOfferMalformed: invalidOffer,
  manageBuyOfferSellNoTrust: sellTrust,
  manageBuyOfferBuyNoTrust: buyTrust,
  manageBuyOfferSellNotAuthorized: sellAuthorization,
  manageBuyOfferBuyNotAuthorized: buyAuthorization,
  manageBuyOfferLineFull: offerLimit,
  manageBuyOfferUnderfunded: offerFunds,
  manageBuyOfferCrossSelf: offerCrossSelf,
  manageBuyOfferSellNoIssuer: sellIssuer,
  manageBuyOfferBuyNoIssuer: buyIssuer,
  manageBuyOfferNotFound: offerMissing,
  manageBuyOfferLowReserve: offerReserve,
  manageSellOfferMalformed: invalidOffer,
  manageSellOfferSellNoTrust: sellTrust,
  manageSellOfferBuyNoTrust: buyTrust,
  manageSellOfferSellNotAuthorized: sellAuthorization,
  manageSellOfferBuyNotAuthorized: buyAuthorization,
  manageSellOfferLineFull: offerLimit,
  manageSellOfferUnderfunded: offerFunds,
  manageSellOfferCrossSelf: offerCrossSelf,
  manageSellOfferSellNoIssuer: sellIssuer,
  manageSellOfferBuyNoIssuer: buyIssuer,
  manageSellOfferNotFound: offerMissing,
  manageSellOfferLowReserve: offerReserve,

  liquidityPoolDepositMalformed: "The deposit parameters are invalid.",
  liquidityPoolDepositNoTrust: poolTrust,
  liquidityPoolDepositNotAuthorized: "The account is not authorized to use one of the assets being deposited.",
  liquidityPoolDepositUnderfunded: "The account does not have enough available balance of one of the assets being deposited.",
  liquidityPoolDepositLineFull: "The pool share trustline cannot hold the additional shares.",
  liquidityPoolDepositBadPrice: "The pool’s deposit price is outside the specified bounds.",
  liquidityPoolDepositPoolFull: "The deposit would exceed the pool’s reserve capacity.",
  liquidityPoolDepositTrustlineFrozen: poolFrozen,
  liquidityPoolWithdrawMalformed: "The withdrawal parameters are invalid.",
  liquidityPoolWithdrawNoTrust: poolTrust,
  liquidityPoolWithdrawUnderfunded: "The account does not hold enough pool shares for this withdrawal.",
  liquidityPoolWithdrawLineFull: "Receiving one of the withdrawn assets would exceed its trustline limit.",
  liquidityPoolWithdrawUnderMinimum: "One of the withdrawn amounts would be below the specified minimum.",
  liquidityPoolWithdrawTrustlineFrozen: poolFrozen,

  beginSponsoringFutureReservesMalformed: "An account cannot sponsor its own reserves.",
  beginSponsoringFutureReservesAlreadySponsored: "A sponsorship for this account’s future reserves is already active in the transaction.",
  beginSponsoringFutureReservesRecursive: "The proposed sponsor is already being sponsored in this transaction, or the proposed recipient is already sponsoring another account.",
  endSponsoringFutureReservesNotSponsored: "The source account has no active sponsorship for future reserves in the transaction.",
  revokeSponsorshipDoesNotExist: "The ledger entry or signer whose sponsorship would change does not exist.",
  revokeSponsorshipNotSponsor: "Only the current sponsor or the owner of an unsponsored entry can make this change.",
  revokeSponsorshipLowReserve: "The account that would take on the reserve does not have enough available XLM.",
  revokeSponsorshipOnlyTransferable: "This entry’s sponsorship can be transferred but cannot be removed.",
  revokeSponsorshipMalformed: "The parameters for changing the sponsorship are invalid.",

  createClaimableBalanceMalformed: "The claimable balance parameters are invalid.",
  createClaimableBalanceLowReserve: "There is not enough available XLM to cover the reserve for the claimable balance.",
  createClaimableBalanceNoTrust: "The source account has no trustline for the asset it would set aside.",
  createClaimableBalanceNotAuthorized: "The source account is not authorized to transfer this asset.",
  createClaimableBalanceUnderfunded: "The source account does not have enough available funds to set aside the specified amount.",
  claimClaimableBalanceDoesNotExist: claimableBalanceMissing,
  claimClaimableBalanceCannotClaim: "The source account is not listed as a claimant, or its claim conditions are not met.",
  claimClaimableBalanceLineFull: recipientLimit,
  claimClaimableBalanceNoTrust: "The claimant has no trustline for the asset it would receive.",
  claimClaimableBalanceNotAuthorized: "The claimant is not authorized to receive this asset.",
  claimClaimableBalanceTrustlineFrozen: "The claimant’s trustline is frozen, or its account is frozen for an XLM claim.",
  clawbackMalformed: "The clawback parameters are invalid.",
  clawbackNotClawbackEnabled: "Clawback is not enabled on the specified trustline.",
  clawbackNoTrust: "The account named in the clawback has no trustline for the asset.",
  clawbackUnderfunded: "The account named in the clawback has too little available balance of the asset.",
  clawbackClaimableBalanceDoesNotExist: claimableBalanceMissing,
  clawbackClaimableBalanceNotIssuer: "The source account is not the issuer of the asset in the claimable balance.",
  clawbackClaimableBalanceNotClawbackEnabled: "Clawback is not enabled on this claimable balance.",

  invokeHostFunctionMalformed: "The Soroban invocation parameters are invalid.",
  invokeHostFunctionTrapped: "The Soroban host function failed during execution.",
  invokeHostFunctionResourceLimitExceeded: resourceLimit,
  invokeHostFunctionEntryArchived: "The invocation needed an archived ledger entry.",
  invokeHostFunctionInsufficientRefundableFee: refundableFee,
  extendFootprintTtlMalformed: "The ledger entry lifetime extension parameters are invalid.",
  extendFootprintTtlResourceLimitExceeded: resourceLimit,
  extendFootprintTtlInsufficientRefundableFee: refundableFee,
  restoreFootprintMalformed: "The archived ledger entry restoration parameters are invalid.",
  restoreFootprintResourceLimitExceeded: resourceLimit,
  restoreFootprintInsufficientRefundableFee: refundableFee,
};

/** Explain only exact result codes whose meaning is known. */
export function explainStellarResult(code: string): string | undefined {
  return Object.hasOwn(failures, code) ? failures[code] : undefined;
}

// What the signer can change before signing again. A code without a general
// remedy (a protocol limit, an immutable flag, an internal error) has none.
const fixFunds = "Add funds to the sending account or send less. Balances held for the XLM reserve or open offers cannot be spent.";
const fixSenderTrust = "Add a trustline for the asset to the sending account and fund it first.";
const fixSenderAuthorization = "Ask the asset issuer to authorize the sending account’s trustline.";
const fixRecipientTrust = "The recipient must add a trustline for the asset first. A claimable balance can deliver it without one.";
const fixRecipientAuthorization = "Ask the asset issuer to authorize the recipient’s trustline.";
const fixRecipientLimit = "The recipient can raise their trustline limit, or you can send less.";
const fixDestination = "Check the destination address. A new account must be created with Create account before it can receive a payment.";
const fixIssuer = "Check the asset code and issuer address.";
const fixPathIssuer = "Choose a path whose assets all have existing issuers.";
const fixPathLiquidity = "Find a new path with current liquidity, or send a smaller amount.";
const fixPathCrossSelf = "Change or cancel the sending account’s own offers on that market, or choose another path.";
const fixInvalidPayment = "Check the amount, assets and destination. Amounts must be positive.";
const fixReserve = "Add XLM to the account to cover the reserve for the new entry, or remove entries it no longer needs.";
const fixTrustline = "Check the trustor and asset. The account must add the trustline before its flags can change.";
const fixRevoke = "The issuer must have authorization revocable set before it can revoke.";
const fixRevokeReserve = "Add XLM to cover the reserve for the claimable balances the revocation creates.";
const fixInvalidOffer = "Check the offer’s amount, price and assets. The two assets must differ.";
const fixOfferFunds = "Add the asset being sold or offer less. Balances held for the reserve or other offers cannot be used.";
const fixOfferLimit = "Raise the trustline limit for the asset being bought, or offer less.";
const fixOfferCrossSelf = "Cancel or change the account’s opposing offer first.";
const fixOfferMissing = "Check the offer ID. The offer may already be filled or removed.";
const fixSellTrust = "Add a trustline for the asset being sold.";
const fixBuyTrust = "Add a trustline for the asset being bought.";
const fixTradeAuthorization = "Ask the asset issuer to authorize the account’s trustline for that asset.";
const fixPoolTrust = "Add the trustlines the pool requires first.";
const fixFrozen = "Ask the asset issuer to restore the trustline’s authorization.";
const fixClaimableBalance = "Check the balance ID. It may already have been claimed or clawed back.";
const fixResources = "Simulate the transaction again and use the resource limits it returns, with some headroom.";
const fixRefundableFee = "Simulate again and raise the resource fee to cover the refundable costs, such as rent and events.";
const fixSelfTrust = "Remove the operation. An issuer needs no trustline for its own asset.";
const fixSourceSigners = "Sign with keys whose combined weight meets the source account’s threshold for these operations.";

const fixes: Readonly<Record<string, string>> = {
  txTooEarly: "Submit after the transaction’s earliest allowed time or ledger.",
  txTooLate: "Sign a new transaction with a later time or ledger bound and submit it promptly.",
  txMissingOperation: "Add at least one operation.",
  txBadSeq: "Load the source account’s current sequence number and sign a new transaction.",
  txBadAuth: fixSourceSigners,
  txInsufficientBalance: "Add XLM to the fee-paying account.",
  txNoAccount: "Create and fund the source account first.",
  txInsufficientFee: "Raise the fee bid. Recent fee statistics show what the network is accepting.",
  txBadAuthExtra: "Remove the signatures the transaction does not need.",
  txBadSponsorship: "End every sponsorship the transaction begins with End sponsoring future reserves.",
  txBadMinSeqAgeOrGap: "Wait until the minimum sequence age or ledger gap has passed, then submit.",
  txMalformed: "Check the transaction’s preconditions, then sign it again.",
  txSorobanInvalid: "Simulate the transaction and use the resources and fee it returns.",

  opBadAuth: fixSourceSigners,
  opNoAccount: "Create and fund the operation’s source account first.",
  opTooManySubentries: "Remove trustlines, offers or data entries the account no longer needs.",
  opExceededWorkLimit: "Use a smaller amount or a simpler path.",
  opTooManySponsoring: "Remove sponsorships the sponsoring account no longer needs.",

  createAccountMalformed: "Use a destination other than the source account and a starting balance that is not negative.",
  createAccountUnderfunded: "Add XLM to the funding account or lower the starting balance.",
  createAccountLowReserve: "Use a starting balance of at least the minimum account balance, two base reserves.",
  createAccountAlreadyExist: "The account already exists: send it a payment instead.",
  accountMergeMalformed: "Choose a different destination account.",
  accountMergeNoAccount: "Check the destination address.",
  accountMergeHasSubEntries: "Remove its trustlines, offers, data entries and extra signers first.",
  accountMergeDestFull: "Merge into an account that can hold the balance.",
  accountMergeIsSponsor: "Transfer or revoke the sponsorships it still holds first.",
  setOptionsLowReserve: fixReserve,
  setOptionsTooManySigners: "Remove a signer first. An account can have at most 20.",
  setOptionsBadFlags: "Check the flags being set and cleared.",
  setOptionsInvalidInflation: "Use an existing account as the inflation destination.",
  setOptionsUnknownFlag: "Remove the unknown flag.",
  setOptionsThresholdOutOfRange: "Use weights and thresholds from 0 to 255.",
  setOptionsBadSigner: "Check the signer key. An account cannot add its own master key as a signer.",
  setOptionsInvalidHomeDomain: "Use a home domain of printable ASCII characters, 32 at most.",
  setOptionsAuthRevocableRequired: "Keep authorization revocable while clawback is enabled.",
  manageDataNameNotFound: "Check the entry name. It may already be removed.",
  manageDataLowReserve: fixReserve,
  manageDataInvalidName: "Use a name of 1 to 64 printable ASCII characters.",
  bumpSequenceBadSeq: "Use a sequence number that is not negative.",

  paymentMalformed: fixInvalidPayment,
  paymentUnderfunded: fixFunds,
  paymentSrcNoTrust: fixSenderTrust,
  paymentSrcNotAuthorized: fixSenderAuthorization,
  paymentNoDestination: fixDestination,
  paymentNoTrust: fixRecipientTrust,
  paymentNotAuthorized: fixRecipientAuthorization,
  paymentLineFull: fixRecipientLimit,
  paymentNoIssuer: fixIssuer,
  pathPaymentStrictSendMalformed: fixInvalidPayment,
  pathPaymentStrictSendUnderfunded: fixFunds,
  pathPaymentStrictSendSrcNoTrust: fixSenderTrust,
  pathPaymentStrictSendSrcNotAuthorized: fixSenderAuthorization,
  pathPaymentStrictSendNoDestination: fixDestination,
  pathPaymentStrictSendNoTrust: fixRecipientTrust,
  pathPaymentStrictSendNotAuthorized: fixRecipientAuthorization,
  pathPaymentStrictSendLineFull: fixRecipientLimit,
  pathPaymentStrictSendNoIssuer: fixPathIssuer,
  pathPaymentStrictSendTooFewOffers: fixPathLiquidity,
  pathPaymentStrictSendOfferCrossSelf: fixPathCrossSelf,
  pathPaymentStrictSendUnderDestmin: "Find a fresh path at current prices, or lower the destination minimum.",
  pathPaymentStrictReceiveMalformed: fixInvalidPayment,
  pathPaymentStrictReceiveUnderfunded: fixFunds,
  pathPaymentStrictReceiveSrcNoTrust: fixSenderTrust,
  pathPaymentStrictReceiveSrcNotAuthorized: fixSenderAuthorization,
  pathPaymentStrictReceiveNoDestination: fixDestination,
  pathPaymentStrictReceiveNoTrust: fixRecipientTrust,
  pathPaymentStrictReceiveNotAuthorized: fixRecipientAuthorization,
  pathPaymentStrictReceiveLineFull: fixRecipientLimit,
  pathPaymentStrictReceiveNoIssuer: fixPathIssuer,
  pathPaymentStrictReceiveTooFewOffers: fixPathLiquidity,
  pathPaymentStrictReceiveOfferCrossSelf: fixPathCrossSelf,
  pathPaymentStrictReceiveOverSendmax: "Find a fresh path at current prices, or raise the send maximum.",

  changeTrustMalformed: "Check the asset and the limit.",
  changeTrustNoIssuer: fixIssuer,
  changeTrustInvalidLimit: "Set a limit no lower than the current balance plus buying liabilities.",
  changeTrustLowReserve: fixReserve,
  changeTrustSelfNotAllowed: fixSelfTrust,
  changeTrustTrustLineMissing: "Add trustlines for both pool assets first.",
  changeTrustCannotDelete: "Withdraw from the pool and remove its pool share trustline first.",
  changeTrustNotAuthMaintainLiabilities: fixFrozen,
  allowTrustMalformed: "Check the asset and the authorization flags.",
  allowTrustNoTrustLine: fixTrustline,
  allowTrustCantRevoke: fixRevoke,
  allowTrustSelfNotAllowed: fixSelfTrust,
  allowTrustLowReserve: fixRevokeReserve,
  setTrustLineFlagsMalformed: "Check the asset and the flags being set and cleared.",
  setTrustLineFlagsNoTrustLine: fixTrustline,
  setTrustLineFlagsCantRevoke: fixRevoke,
  setTrustLineFlagsInvalidState: "Set flags that can coexist. Authorized and authorized to maintain liabilities exclude each other.",
  setTrustLineFlagsLowReserve: fixRevokeReserve,

  manageBuyOfferMalformed: fixInvalidOffer,
  manageBuyOfferSellNoTrust: fixSellTrust,
  manageBuyOfferBuyNoTrust: fixBuyTrust,
  manageBuyOfferSellNotAuthorized: fixTradeAuthorization,
  manageBuyOfferBuyNotAuthorized: fixTradeAuthorization,
  manageBuyOfferLineFull: fixOfferLimit,
  manageBuyOfferUnderfunded: fixOfferFunds,
  manageBuyOfferCrossSelf: fixOfferCrossSelf,
  manageBuyOfferSellNoIssuer: fixIssuer,
  manageBuyOfferBuyNoIssuer: fixIssuer,
  manageBuyOfferNotFound: fixOfferMissing,
  manageBuyOfferLowReserve: fixReserve,
  manageSellOfferMalformed: fixInvalidOffer,
  manageSellOfferSellNoTrust: fixSellTrust,
  manageSellOfferBuyNoTrust: fixBuyTrust,
  manageSellOfferSellNotAuthorized: fixTradeAuthorization,
  manageSellOfferBuyNotAuthorized: fixTradeAuthorization,
  manageSellOfferLineFull: fixOfferLimit,
  manageSellOfferUnderfunded: fixOfferFunds,
  manageSellOfferCrossSelf: fixOfferCrossSelf,
  manageSellOfferSellNoIssuer: fixIssuer,
  manageSellOfferBuyNoIssuer: fixIssuer,
  manageSellOfferNotFound: fixOfferMissing,
  manageSellOfferLowReserve: fixReserve,

  liquidityPoolDepositMalformed: "Check the amounts and the price bounds.",
  liquidityPoolDepositNoTrust: fixPoolTrust,
  liquidityPoolDepositNotAuthorized: fixTradeAuthorization,
  liquidityPoolDepositUnderfunded: "Add the assets being deposited, or deposit less.",
  liquidityPoolDepositLineFull: "Raise the pool share trustline limit.",
  liquidityPoolDepositBadPrice: "Widen the price bounds, or retry at the pool’s current price.",
  liquidityPoolDepositPoolFull: "Deposit less.",
  liquidityPoolDepositTrustlineFrozen: fixFrozen,
  liquidityPoolWithdrawMalformed: "Check the amount and the minimums.",
  liquidityPoolWithdrawNoTrust: fixPoolTrust,
  liquidityPoolWithdrawUnderfunded: "Withdraw no more pool shares than the account holds.",
  liquidityPoolWithdrawLineFull: "Raise the trustline limit for the asset being withdrawn.",
  liquidityPoolWithdrawUnderMinimum: "Lower the minimum amounts, or withdraw when the pool’s price is better.",
  liquidityPoolWithdrawTrustlineFrozen: fixFrozen,

  beginSponsoringFutureReservesMalformed: "Choose another account to sponsor.",
  beginSponsoringFutureReservesAlreadySponsored: "End the active sponsorship before starting another.",
  endSponsoringFutureReservesNotSponsored: "Begin sponsoring future reserves earlier in the transaction.",
  revokeSponsorshipDoesNotExist: "Check the ledger entry or signer.",
  revokeSponsorshipNotSponsor: "Make the current sponsor the operation’s source, or the entry’s owner if it has no sponsor.",
  revokeSponsorshipLowReserve: "Add XLM to the account that would take on the reserve.",
  revokeSponsorshipOnlyTransferable: "Transfer the sponsorship to another account instead.",
  revokeSponsorshipMalformed: "Check the sponsorship parameters.",

  createClaimableBalanceMalformed: "Check the amount, asset and claimants.",
  createClaimableBalanceLowReserve: fixReserve,
  createClaimableBalanceNoTrust: fixSenderTrust,
  createClaimableBalanceNotAuthorized: fixSenderAuthorization,
  createClaimableBalanceUnderfunded: fixFunds,
  claimClaimableBalanceDoesNotExist: fixClaimableBalance,
  claimClaimableBalanceCannotClaim: "Claim from a listed claimant account once its conditions are met.",
  claimClaimableBalanceLineFull: "Raise the trustline limit for the asset.",
  claimClaimableBalanceNoTrust: "Add a trustline for the asset before claiming.",
  claimClaimableBalanceNotAuthorized: fixRecipientAuthorization,
  claimClaimableBalanceTrustlineFrozen: fixFrozen,
  clawbackMalformed: "Check the amount and the asset.",
  clawbackUnderfunded: "Claw back no more than the account’s available balance.",
  clawbackClaimableBalanceDoesNotExist: fixClaimableBalance,
  clawbackClaimableBalanceNotIssuer: "Sign as the asset’s issuer.",

  invokeHostFunctionMalformed: "Check the invocation’s arguments, footprint and authorization.",
  invokeHostFunctionTrapped: "Read the contract’s error, then simulate the call before signing again.",
  invokeHostFunctionResourceLimitExceeded: fixResources,
  invokeHostFunctionEntryArchived: "Restore the archived entries, then retry. Simulation lists the entries that need it.",
  invokeHostFunctionInsufficientRefundableFee: fixRefundableFee,
  extendFootprintTtlMalformed: "Check the footprint. It must list only the entries to extend.",
  extendFootprintTtlResourceLimitExceeded: fixResources,
  extendFootprintTtlInsufficientRefundableFee: fixRefundableFee,
  restoreFootprintMalformed: "Check the footprint. It must list only the archived entries to restore.",
  restoreFootprintResourceLimitExceeded: fixResources,
  restoreFootprintInsufficientRefundableFee: fixRefundableFee,
};

/** What to change before signing again, for exact failure codes that have a general remedy. */
export function stellarResultFix(code: string): string | undefined {
  return Object.hasOwn(fixes, code) ? fixes[code] : undefined;
}

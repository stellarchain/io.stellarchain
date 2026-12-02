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

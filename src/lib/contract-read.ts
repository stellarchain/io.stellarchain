import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { assetContractId } from "./contract-token";
import { isLedgerSequence } from "./ledger-sequence";
import { recordedChainTime } from "./recorded-chain-time";

export const CONTRACT_READ_PATH = "/api/contracts/read";

const isContractReadAddress = (address: string) =>
  StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);

const target = { contractId: z.string().length(56), asset: z.string().max(69) };
const request = z.discriminatedUnion("function", [
  z.strictObject({ ...target, function: z.literal("decimals") }),
  z.strictObject({ ...target, function: z.literal("balance"), address: z.string().length(56).refine(isContractReadAddress) }),
]);
export type ContractReadRequest = z.infer<typeof request>;

export function parseContractReadRequest(value: unknown): ContractReadRequest | null {
  const parsed = request.safeParse(value);
  return parsed.success && assetContractId(parsed.data.asset) === parsed.data.contractId ? parsed.data : null;
}

const evidence = {
  contractId: z.string().length(56),
  function: z.enum(["decimals", "balance"]),
  ledger: z.number().refine(isLedgerSequence),
  observedAt: recordedChainTime,
};
export const exactSimulationCount = z.string().regex(/^(?:0|[1-9]\d{0,19})$/);
const response = z.discriminatedUnion("status", [
  z.object({ ...evidence, status: z.literal("failed") }),
  z.object({
    ...evidence, status: z.literal("succeeded"),
    valueType: z.enum(["u32", "i128"]),
    value: z.string().regex(/^(?:0|-?[1-9]\d{0,38})$/),
    resultXdr: z.string().max(28),
    minResourceFee: exactSimulationCount.nullable(),
    cpuInstructions: exactSimulationCount.nullable(),
    memoryBytes: exactSimulationCount.nullable(),
  }),
]);
export type ContractReadResult = z.infer<typeof response>;

export function parseContractReadResult(value: unknown, expected: ContractReadRequest): ContractReadResult | null {
  const parsed = response.safeParse(value);
  if (!parsed.success || parsed.data.contractId !== expected.contractId || parsed.data.function !== expected.function) return null;
  const expectedType = expected.function === "decimals" ? "u32" : "i128";
  return parsed.data.status === "failed" || parsed.data.valueType === expectedType ? parsed.data : null;
}

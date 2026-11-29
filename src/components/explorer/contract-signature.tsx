import type { ContractFunction } from "@/lib/contract-detail";

type SignatureParameters = { args?: ContractFunction["args"] | null };

export function formatContractSignature({
  name,
  args,
  return_type,
}: Pick<ContractFunction, "name" | "return_type"> & SignatureParameters) {
  const parameters = (args ?? []).map((arg) => arg.name + ": " + arg.type).join(", ");
  return name + "(" + parameters + ") → " + return_type;
}

export function ContractSignatureParameters({ args }: SignatureParameters) {
  return (
    <>
      <span className="text-tertiary">(</span>
      {(args ?? []).map((arg, index) => (
        <span key={arg.name + index}>
          {index > 0 && <span className="text-tertiary">, </span>}
          <span className="text-heading">{arg.name}</span>
          <span className="text-tertiary">: </span>
          <span className="text-ios-teal">{arg.type}</span>
        </span>
      ))}
      <span className="text-tertiary">)</span>
    </>
  );
}

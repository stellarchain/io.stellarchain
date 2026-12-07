import { Fragment } from "react";
import { formatAccountBalance } from "@/lib/account-balances";
import { assetIssuerOf, type AccountActionPart } from "@/lib/entity-breakdown";
import { Address } from "./address";

/** `CODE:ISSUER`. The native asset has no issuer, and an identity that could not be read names none. */
const isIssued = (asset: string) => /^[^:]+:G[A-Z2-7]{55}$/.test(asset);

function Part({ part, issuer }: { part: AccountActionPart; issuer: boolean }) {
  if (part.kind === "text") return part.text;
  if (part.kind === "function") return <code className="font-mono text-contract">{part.text}</code>;
  if (part.kind === "entity") return <Address id={part.id} inline link={false} />;
  return (
    <>
      <span className="tabular-nums">{formatAccountBalance(part.amount)}</span>{" "}
      <span title={part.asset}>{part.asset.split(":")[0]}</span>
      {issuer && (
        <>
          {" ("}
          <Address id={assetIssuerOf(part.asset)} inline link={false} />
          {")"}
        </>
      )}
    </>
  );
}

/** The positions of the amounts that first name each issued asset. */
function firstIssued(parts: readonly AccountActionPart[]): Set<number> {
  const seen = new Set<string>(), firsts = new Set<number>();
  parts.forEach((part, index) => {
    if (part.kind !== "amount" || !isIssued(part.asset) || seen.has(part.asset)) return;
    seen.add(part.asset);
    firsts.add(index);
  });
  return firsts;
}

/**
 * A sentence of the operation vocabulary set as a line of text: a page's headline, or a cell's
 * figure. Addresses are words, named as everywhere else, and amounts are exact. A code is not an
 * asset: where an issued asset is first named its issuer follows the code, as `assetWithIssuer`
 * writes it (`USDC (GA5Z…KZVN)`), so a line cut short loses its last party before it loses what
 * the asset is. It holds no links: a headline is cut short on a narrow screen, and the parties it
 * names are linked where they are listed.
 */
export function ActionSentence({ parts }: { parts: readonly AccountActionPart[] }) {
  const firsts = firstIssued(parts);
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && " "}
          <Part part={part} issuer={firsts.has(index)} />
        </Fragment>
      ))}
    </>
  );
}

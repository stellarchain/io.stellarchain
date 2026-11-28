"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CircleAlert, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RECOVERY_PHRASE_MESSAGE, SECRET_KEY_MESSAGE, muxedAddress, readIdentifier, secretKind } from "@/lib/tools-address";
import { ExampleButton, ResultRow, useHashDraft, useHashParams, useToolReady } from "./tools-parts";

// Public, well-known Mainnet identifiers: the USDC issuer and its asset contract.
const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const EXAMPLES = [
  { label: "Account", value: USDC_ISSUER },
  { label: "Muxed account", value: "MA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KAAAAAAAAAAAFJOYK" },
  { label: "Contract", value: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75" },
  { label: "Asset", value: `USDC:${USDC_ISSUER}` },
  { label: "XLM", value: "XLM" },
] as const;

/** Converts one identifier between its encodings. Local: nothing is sent or stored. */
export function AddressTool() {
  const [params, setHash] = useHashParams();
  // A secret in a shared link is never shown: it is dropped from the field and from the link.
  const linked = params.get("q") ?? "";
  const linkedSecret = secretKind(linked);
  const [text, setText] = useHashDraft(linkedSecret ? "" : linked);
  const [refused, setRefused] = useState<"secret" | "phrase" | null>(null);
  // The refusal outlives the link it came from, which is stripped just below.
  if (linkedSecret && refused !== linkedSecret) setRefused(linkedSecret);
  const [muxId, setMuxId] = useHashDraft(params.get("id") ?? "");
  const inputId = useId(), muxInputId = useId();
  const ready = useToolReady();
  useEffect(() => {
    if (linkedSecret) setHash({ q: null, id: null });
  }, [linkedSecret, setHash]);

  const reading = useMemo(() => readIdentifier(text), [text]);
  const account = reading.kind === "ok" && reading.type === "account" ? reading.canonical : null;
  const muxed = useMemo(() => (account && muxId.trim() ? muxedAddress(account, muxId) : null), [account, muxId]);

  const change = (value: string) => {
    const secret = secretKind(value);
    if (secret) {
      // The field is cleared before the value is kept anywhere.
      setRefused(secret);
      setText("");
      setMuxId("");
      setHash({ q: null, id: null });
      return;
    }
    setRefused(null);
    setText(value);
    setMuxId("");
    const next = readIdentifier(value);
    // Only a valid public identifier goes into the link.
    setHash({ q: next.kind === "ok" ? next.canonical : null, id: null });
  };
  const changeMuxId = (value: string) => {
    setMuxId(value);
    setHash({ id: account && muxedAddress(account, value).ok ? value.trim() : null });
  };

  return (
    <Card data-tool-ready={ready ? "" : undefined}>
      <CardHeader>
        <CardTitle>Address converter</CardTitle>
        <CardDescription>Converted in this browser. Public identifiers only: a secret key is refused and never stored.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={inputId}>Address, hex id or asset</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              value={text}
              onChange={(event) => change(event.target.value)}
              placeholder="G…, M…, C…, 64 hex characters, or CODE:ISSUER"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              aria-invalid={reading.kind === "error" || undefined}
              className="h-9 font-mono md:text-[0.8125rem]"
            />
            <Button variant="outline" className="h-9" disabled={!text} onClick={() => change("")}>Clear</Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1" aria-label="Examples">
            <span className="text-xs text-tertiary">Examples</span>
            {EXAMPLES.map((example) => (
              <ExampleButton key={example.label} onClick={() => change(example.value)}>{example.label}</ExampleButton>
            ))}
          </div>
        </div>

        <div aria-live="polite" className="flex flex-col gap-4">
          {refused && (
            <Alert variant="destructive">
              <ShieldAlert aria-hidden />
              <AlertTitle>{refused === "secret" ? "Secret key refused" : "Recovery phrase refused"}</AlertTitle>
              <AlertDescription>{refused === "secret" ? SECRET_KEY_MESSAGE : RECOVERY_PHRASE_MESSAGE}</AlertDescription>
            </Alert>
          )}
          {reading.kind === "error" && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertTitle>Not a valid identifier</AlertTitle>
              <AlertDescription>{reading.message}</AlertDescription>
            </Alert>
          )}
          {reading.kind === "empty" && !refused && (
            <p className="text-[0.8125rem] leading-relaxed text-secondary">
              Paste an account (G), muxed account (M) or contract (C) address, a 64-character hex id, or an asset as CODE:ISSUER. You get every form of it: hex, the base account and id of a muxed address, and an asset&apos;s contract address on Mainnet.
            </p>
          )}
          {reading.kind === "ok" && (
            <section aria-label="Conversion" className="flex flex-col gap-3 border-t-[0.5px] border-split pt-4">
              <div>
                <h2 className="text-[0.9375rem] font-semibold text-heading">{reading.title}</h2>
                <p className="mt-0.5 max-w-2xl text-[0.8125rem] leading-relaxed text-secondary">{reading.summary}</p>
              </div>
              <dl>
                {reading.facts.map((fact) => (
                  <ResultRow key={fact.label} label={fact.label} value={fact.value} target={fact.ref} note={fact.note ? fact.note + "." : undefined} />
                ))}
                {account && (
                  <div className="grid gap-1 border-t-[0.5px] border-split py-3 last:pb-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-[0.8125rem] text-secondary">
                      <Label htmlFor={muxInputId} className="font-normal text-secondary">Muxed id</Label>
                    </dt>
                    <dd className="min-w-0">
                      <Input
                        id={muxInputId}
                        value={muxId}
                        onChange={(event) => changeMuxId(event.target.value)}
                        inputMode="numeric"
                        placeholder="A whole number, for example 42"
                        autoComplete="off"
                        aria-invalid={muxed?.ok === false || undefined}
                        aria-describedby={`${muxInputId}-note`}
                        className="h-9 max-w-xs font-mono md:text-[0.8125rem]"
                      />
                      <p id={`${muxInputId}-note`} className={muxed?.ok === false ? "mt-1 text-xs text-ios-red" : "mt-1 text-xs text-tertiary"}>
                        {muxed?.ok === false ? muxed.error : "Add an id to get this account's muxed address."}
                      </p>
                    </dd>
                  </div>
                )}
                {muxed?.ok && <ResultRow label="Muxed address" value={muxed.address} note="Payments to it settle on the account above; the id travels with them." />}
              </dl>
            </section>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

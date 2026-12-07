"use client";

import { Fragment, type ReactNode, useState } from "react";
import { CheckmarkStarburst16Regular, ChevronRight16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { LeaderBoard, OrganisationStanding, ValidatorStanding } from "@/lib/validators";
import { LedStrip, ValidatorDot, ledgerNumber, shortKey, STATE_TEXT } from "@/widgets/stellar/validators-parts";
import { Address } from "./address";
import { StatusBar } from "./list-toolbar";
import { NavigationLink } from "./navigation-link";

const LINK = "rounded-sm text-ios-blue tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
const share = (led: number, of: number) => (of ? `${((led / of) * 100).toFixed(1)}%` : "—");

/** The newest ledger a validator or organisation led, and how far back it is. */
function LastLed({ sequence, newest }: { sequence: number | null; newest: number | null }) {
  if (sequence === null) return <span className="text-muted-foreground">{newest === null ? "—" : "None in the window"}</span>;
  const back = newest === null ? null : newest - sequence;
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <NavigationLink href={`/ledgers/${sequence}`} className={LINK}>
        {ledgerNumber(sequence)}
      </NavigationLink>
      {back !== null && <span className="truncate text-xs text-muted-foreground max-xl:hidden">{back === 0 ? "the newest" : `${back} ${back === 1 ? "ledger" : "ledgers"} back`}</span>}
    </span>
  );
}

function ValidatorRow({ validator, board, id, newestLeader }: { validator: ValidatorStanding; board: LeaderBoard; id: string; newestLeader: string | null }) {
  const name = validator.name ?? shortKey(validator.key);
  return (
    <TableRow id={id} data-validator={validator.key} className="bg-muted/40 hover:bg-muted/40">
      <TableCell className="pl-11 max-sm:pl-7">
        <span className="flex min-w-0 items-center gap-2">
          <ValidatorDot state={validator.state} newest={validator.key === newestLeader} />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="flex min-w-0 items-center gap-1 font-medium">
              {/* A phone has no room for one line: the name wraps there instead of being cut. */}
              <span className="truncate max-sm:whitespace-normal" title={name}>
                {name}
              </span>
              {validator.verified && (
                <>
                  <CheckmarkStarburst16Regular aria-hidden className="size-3.5 shrink-0 text-primary" />
                  <span className="sr-only"> (label verified by the Directory)</span>
                </>
              )}
            </span>
            {validator.host && (
              <span className="truncate font-mono text-[11px] text-muted-foreground max-sm:hidden" title={`Peer host ${validator.host}`}>
                {validator.host}
              </span>
            )}
          </span>
        </span>
      </TableCell>
      <TableCell title="A validator signing key. It may have no ledger account, so it is not linked.">
        <span className="max-sm:hidden">
          <Address id={validator.key} label={false} link={false} copy />
        </span>
        <span className="sm:hidden">
          <Address id={validator.key} label={false} link={false} copy />
        </span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {!board.ledgers ? (
          <span className="text-muted-foreground">—</span>
        ) : validator.led ? (
          <>
            <span className="font-medium">{validator.led}</span>
            <span className="text-muted-foreground max-sm:hidden"> · {share(validator.led, board.signed)}</span>
          </>
        ) : (
          <span className={validator.state === "quiet" ? "text-ios-orange" : "text-muted-foreground"}>{STATE_TEXT[validator.state]}</span>
        )}
      </TableCell>
      <TableCell className="max-md:hidden">
        <LastLed sequence={validator.lastLed} newest={board.newest?.sequence ?? null} />
      </TableCell>
      <TableCell className="max-lg:hidden">
        <LedStrip strip={validator.strip} peak={2} label={`${name}: ledgers led in each twentieth of the window, oldest first: ${validator.strip.map((value) => value ?? "none").join(", ")}`} />
      </TableCell>
    </TableRow>
  );
}

function OrganisationRows({ organisation, board, open, onToggle, newestLeader }: { organisation: OrganisationStanding; board: LeaderBoard; open: boolean; onToggle: () => void; newestLeader: string | null }) {
  const led = organisation.validators.filter((validator) => validator.led > 0).length;
  const ids = organisation.validators.map((validator) => `validator-${validator.key}`);
  return (
    <Fragment>
      <TableRow data-organisation={organisation.id} data-open={open}>
        <TableCell>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? ids.join(" ") : undefined}
            onClick={onToggle}
            className="-my-1 flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight16Regular aria-hidden className={`size-4 shrink-0 text-muted-foreground ${open ? "rotate-90" : ""}`} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className={`truncate font-medium ${organisation.listed ? "" : "text-ios-orange"}`} title={organisation.name}>
                {organisation.name}
              </span>
              {organisation.homeDomain && <span className="truncate text-[11px] text-muted-foreground">{organisation.homeDomain}</span>}
            </span>
            <span className="sr-only">
              , {organisation.validators.length} validators, {open ? "shown" : "hidden"}
            </span>
          </button>
        </TableCell>
        <TableCell>
          <span className="flex items-center gap-2">
            <span className="flex items-center gap-1" aria-hidden>
              {organisation.validators.map((validator) => (
                <ValidatorDot key={validator.key} state={validator.state} newest={validator.key === newestLeader} />
              ))}
            </span>
            <span className="truncate text-xs text-muted-foreground tabular-nums">
              {board.ledgers ? (
                <>
                  {led} of {organisation.validators.length}
                  <span className="max-sm:hidden"> led</span>
                </>
              ) : (
                `${organisation.validators.length} listed`
              )}
            </span>
          </span>
        </TableCell>
        <TableCell className="text-right tabular-nums">
          {board.ledgers ? (
            <>
              <span className="font-medium">{organisation.led}</span>
              <span className="text-muted-foreground max-sm:hidden"> · {share(organisation.led, board.signed)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TableCell>
        <TableCell className="max-md:hidden">
          <LastLed sequence={organisation.lastLed} newest={board.newest?.sequence ?? null} />
        </TableCell>
        <TableCell className="max-lg:hidden">
          <LedStrip strip={organisation.strip} peak={3} label={`${organisation.name}: ledgers led in each twentieth of the window, oldest first: ${organisation.strip.map((value) => value ?? "none").join(", ")}`} />
        </TableCell>
      </TableRow>
      {open && organisation.validators.map((validator, at) => <ValidatorRow key={validator.key} id={ids[at]} validator={validator} board={board} newestLeader={newestLeader} />)}
    </Fragment>
  );
}

/**
 * Organisations of the top tier and, under each, its validators: how many
 * ledgers each led in the window, the newest one, and the window as a strip.
 * A search opens every organisation it matches; otherwise the reader opens
 * them.
 */
export function ValidatorsTable({ board, organisations, observed, searching, status }: { board: LeaderBoard; organisations: readonly OrganisationStanding[]; observed?: readonly ValidatorStanding[]; searching: boolean; /** The count line of the status bar. */ status: ReactNode }) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const all = organisations.length > 0 && organisations.every((organisation) => opened.has(organisation.id));
  const toggle = (id: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const newestLeader = board.newest?.leader ?? null;
  return (
    <>
      <StatusBar
        actions={!observed && (
          <Button variant="ghost" size="sm" disabled={searching || !organisations.length} onClick={() => setOpened(all ? new Set() : new Set(organisations.map((organisation) => organisation.id)))}>
            {all || searching ? "Hide validators" : "Show all validators"}
          </Button>
        )}
      >
        {status}
      </StatusBar>
      <Table aria-label={observed ? "Observed validator keys" : "Organisations and validators"} className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[45%] sm:w-[34%] lg:w-[27%]">{observed ? "Validator" : "Organisation"}</TableHead>
            <TableHead className="w-[35%] sm:w-auto lg:w-[21%]">{observed ? "Signing key" : "Validators"}</TableHead>
            <TableHead className="w-[20%] text-right sm:w-[16%] lg:w-[12%]">
              <span className="max-sm:hidden">Ledgers led</span>
              <span className="sm:hidden" aria-hidden>
                Led
              </span>
            </TableHead>
            <TableHead className="w-[22%] max-md:hidden lg:w-[20%]">Last led</TableHead>
            <TableHead className="w-[20%] max-lg:hidden">Window, oldest first</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {observed ? observed.map(validator => <ValidatorRow key={validator.key} validator={validator} board={board} id={`validator-${validator.key}`} newestLeader={newestLeader} />) : organisations.map((organisation) => (
            <OrganisationRows key={organisation.id} organisation={organisation} board={board} open={searching || opened.has(organisation.id)} onToggle={() => toggle(organisation.id)} newestLeader={newestLeader} />
          ))}
        </TableBody>
      </Table>
    </>
  );
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { federationAddress } from "../src/lib/federation";

test("a federation address is a name, one star and a domain", () => {
  assert.deepEqual(federationAddress("alice*example.org"), { name: "alice", domain: "example.org" });
  assert.deepEqual(federationAddress("  Bob.Smith+tag*Pay.Example.CO.UK  "), { name: "Bob.Smith+tag", domain: "pay.example.co.uk" });
  // SEP-2 allows an email-like name: the last star is the only star.
  assert.deepEqual(federationAddress("maria@gmail.com*stellar.org"), { name: "maria@gmail.com", domain: "stellar.org" });
  assert.deepEqual(federationAddress("jed*xn--bcher-kva.example"), { name: "jed", domain: "xn--bcher-kva.example" });
});

test("everything else is not a federation address", () => {
  for (const value of [
    "", "*", "alice", "alice*", "*example.org", "alice*example", "alice*localhost", "a*b*example.org",
    "alice smith*example.org", "alice<*example.org", "a,b*example.org", "alice*example..org", "alice*-example.org",
    "ali\u0000ce*example.org", "ali\u007fce*example.org", "alice*wallet.local", "alice*wallet.internal", "alice*wallet.localhost",
    "alice*example.org/path", "alice*example.123", "alice*192.168.0.1", "x".repeat(65) + "*example.org",
    "alice*" + "a".repeat(64) + ".org",
    // Identifiers the search already understands are never mistaken for one.
    "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", "pool:" + "a".repeat(64), "65361580",
  ]) assert.equal(federationAddress(value), null, value);
});

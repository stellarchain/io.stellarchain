import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { QUORUM_REGISTRY, faultTolerance } from "../src/lib/quorum-registry";

const orgs = (...sizes: number[]) => sizes.map((size) => ({ validators: Array.from({ length: size }) }));

test("the registry is the reviewed configuration: ten organisations of three validators, each key valid and listed once", () => {
  const { organisations } = QUORUM_REGISTRY;
  assert.equal(organisations.length, 10);
  const keys = organisations.flatMap((organisation) => organisation.validators.map((validator) => validator.key));
  assert.equal(keys.length, 30);
  assert.equal(new Set(keys).size, 30);
  for (const key of keys) assert.ok(StrKey.isValidEd25519PublicKey(key), key);
  assert.equal(new Set(organisations.map((organisation) => organisation.id)).size, 10);
  assert.equal(new Set(organisations.map((organisation) => organisation.homeDomain)).size, 10);
  for (const organisation of organisations) {
    assert.equal(organisation.validators.length, 3, organisation.name);
    for (const validator of organisation.validators) {
      assert.ok(validator.name.trim(), validator.key);
      assert.match(validator.host, /^[a-z0-9.-]+\.[a-z]+$/, validator.name);
    }
  }
  assert.match(QUORUM_REGISTRY.source, /^https:\/\/github\.com\/stellar\/packages\//);
  assert.match(QUORUM_REGISTRY.reviewedAt, /^\d{4}-\d{2}-\d{2}$/);
});

test("ten organisations of three: seven must agree, three may stop, four halt or split", () => {
  assert.deepEqual(faultTolerance(QUORUM_REGISTRY.organisations), {
    organisations: 10,
    validators: 30,
    agree: 7,
    spare: 3,
    halt: { organisations: 4, validators: 8 },
    split: { organisations: 4, validators: 4 },
  });
});

test("thresholds follow n = 3f + 1 as the organisation count changes", () => {
  const read = (...sizes: number[]) => {
    const result = faultTolerance(orgs(...sizes))!;
    return [result.agree, result.spare, result.halt.organisations, result.halt.validators, result.split.organisations, result.split.validators];
  };
  assert.deepEqual(read(3), [1, 0, 1, 2, 1, 1]);
  assert.deepEqual(read(3, 3, 3, 3), [3, 1, 2, 4, 2, 2]);
  assert.deepEqual(read(3, 3, 3, 3, 3, 3, 3), [5, 2, 3, 6, 3, 3]);
  // Uneven organisations: the cheapest ones to silence or to share are counted first.
  assert.deepEqual(read(3, 3, 3, 5), [3, 1, 2, 4, 2, 2]);
  assert.deepEqual(read(5, 5, 5, 5), [3, 1, 2, 6, 2, 2]);
  assert.deepEqual(read(4, 4, 4, 4), [3, 1, 2, 4, 2, 4]);
});

test("no organisations, or an organisation with no validator, has no tolerance to state", () => {
  assert.equal(faultTolerance([]), null);
  assert.equal(faultTolerance(orgs(3, 0, 3)), null);
});

test("the stated halt and split sizes are the true minimums of a small system, checked by enumeration", () => {
  // Four organisations of three validators: validator v belongs to organisation v / 3.
  const ORGS = 4, SIZE = 3, N = ORGS * SIZE, AGREE = 3, MAJORITY = 2;
  const bits = (set: number) => {
    let count = 0;
    for (let value = set; value; value &= value - 1) count++;
    return count;
  };
  const organisationsMet = (set: number) => {
    let met = 0;
    for (let org = 0; org < ORGS; org++) if (bits((set >> (org * SIZE)) & 0b111) >= MAJORITY) met++;
    return met;
  };
  const quorums: number[] = [];
  for (let set = 1; set < 1 << N; set++) if (organisationsMet(set) >= AGREE) quorums.push(set);
  const all = (1 << N) - 1;
  // Halting: the fewest validators whose absence leaves no quorum among the rest.
  let halt = N;
  for (let failed = 1; failed <= all; failed++) if (bits(failed) < halt && organisationsMet(all & ~failed) < AGREE) halt = bits(failed);
  // Splitting: the smallest overlap two quorums can have, which is what would have to misbehave.
  let split = N;
  for (const first of quorums) for (const second of quorums) split = Math.min(split, bits(first & second));
  const stated = faultTolerance(orgs(3, 3, 3, 3))!;
  assert.equal(stated.agree, AGREE);
  assert.equal(stated.halt.validators, halt);
  assert.equal(stated.split.validators, split);
});

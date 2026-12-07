import { test } from "node:test";
import assert from "node:assert/strict";
import { parentDomain, webhookDestinationProblem } from "../src/lib/alert-destination";

const OPERATOR = ["stellarchain.io", "explorer.example.org"];

test("a public HTTPS host on the default port may receive webhooks", () => {
  for (const destination of [
    "https://hooks.example.com/sc",
    "https://hooks.example.com/sc?team=ops#latest",
    "https://discord.com/api/webhooks/123/abc",
    "https://xn--bcher-kva.example.org/hook",
    "https://HOOKS.Example.COM./sc",
    "https://stellarchain.io.example.com/sc",
  ]) assert.equal(webhookDestinationProblem(destination, OPERATOR), null, destination);
});

test("anything that is not plain HTTPS to the default port is refused with its reason", () => {
  assert.equal(webhookDestinationProblem("http://hooks.example.com/sc"), "Webhook destinations must use HTTPS.");
  assert.equal(webhookDestinationProblem("ftp://hooks.example.com/sc"), "Webhook destinations must use HTTPS.");
  assert.equal(webhookDestinationProblem("https://user:pass@hooks.example.com/"), "Webhook destinations cannot carry credentials.");
  assert.equal(webhookDestinationProblem("https://hooks.example.com:8443/"), "Webhook destinations must use the default HTTPS port.");
  assert.equal(webhookDestinationProblem("https://hooks.example.com:443/"), null, "the default port, written out, is still the default");
  assert.equal(webhookDestinationProblem(""), "Enter a valid webhook URL.");
  assert.equal(webhookDestinationProblem("hooks.example.com/sc"), "Enter a valid webhook URL.");
});

test("addresses and names that are not public hosts are refused in every spelling", () => {
  for (const destination of [
    "https://127.0.0.1/", "https://10.0.0.8/hook", "https://169.254.169.254/latest/meta-data/",
    "https://2130706433/", "https://0x7f.0.0.1/", "https://127.1/", "https://017700000001/",
    "https://[::1]/", "https://[fd00::1]/", "https://[::ffff:10.0.0.1]/",
    "https://localhost/", "https://localhost./", "https://app.localhost/", "https://intranet/",
    "https://printer.local/", "https://db.internal/", "https://nas.lan/", "https://router.home.arpa/",
    "https://service.test/", "https://hidden.onion/", "https://host.invalid/", "https://host.example/",
  ]) assert.equal(webhookDestinationProblem(destination), "Webhook destinations must be public host names.", destination);
});

test("the operator's own services cannot be made a destination", () => {
  for (const destination of [
    "https://stellarchain.io/api/alerts/rules",
    "https://pubnet.stellarchain.io/alerts/v1/rules",
    "https://directory.stellarchain.io/",
    "https://explorer.example.org/",
    "https://api.explorer.example.org/",
  ]) assert.equal(webhookDestinationProblem(destination, OPERATOR), "Webhook destinations cannot be StellarChain's own services.", destination);
  assert.equal(webhookDestinationProblem("https://notstellarchain.io/hook", OPERATOR), null);
});

test("a service host belongs to the domain above it", () => {
  assert.equal(parentDomain("https://pubnet.stellarchain.io"), "stellarchain.io");
  assert.equal(parentDomain("https://a.b.example.com/path"), "b.example.com");
  assert.equal(parentDomain("https://stellarchain.io"), "stellarchain.io");
  assert.equal(parentDomain("not a url"), null);
});

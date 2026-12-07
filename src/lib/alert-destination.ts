/**
 * What a webhook destination must be before the relay hands it to Orion
 * Alerts, which then sends requests there on a visitor's behalf.
 * A name can still resolve to a private address: only the sender can rule
 * that out, at the moment it connects (docs/SECURITY.md, "Alerts write path").
 */
const NOT_PUBLIC = [
  "localhost", "local", "localdomain", "internal", "intranet", "lan", "home", "corp",
  "arpa", "onion", "test", "example", "invalid",
];
const PUBLIC_TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

const under = (host: string, parent: string) => host === parent || host.endsWith(`.${parent}`);

/** A reason the destination is refused, or null when it may be registered. */
export function webhookDestinationProblem(value: string, operatorDomains: readonly string[] = []): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter a valid webhook URL.";
  }
  if (url.protocol !== "https:") return "Webhook destinations must use HTTPS.";
  if (url.username || url.password) return "Webhook destinations cannot carry credentials.";
  if (url.port) return "Webhook destinations must use the default HTTPS port.";
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const labels = host.split(".");
  // The URL parser has already turned every numeric form of an IPv4 address into dotted digits.
  const named = labels.length >= 2 && labels.every(label => label.length > 0) && PUBLIC_TLD.test(labels.at(-1)!);
  if (!named || NOT_PUBLIC.some(suffix => under(host, suffix))) return "Webhook destinations must be public host names.";
  if (operatorDomains.some(domain => under(host, domain))) return "Webhook destinations cannot be StellarChain's own services.";
  return null;
}

/** The domain a service host belongs to: `pubnet.stellarchain.io` is part of `stellarchain.io`. */
export function parentDomain(origin: string): string | null {
  try {
    const labels = new URL(origin).hostname.toLowerCase().split(".");
    return labels.length > 2 ? labels.slice(1).join(".") : labels.join(".");
  } catch {
    return null;
  }
}

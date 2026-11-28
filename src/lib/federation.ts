/**
 * A federation address by its shape: `name*domain` (SEP-2). The explorer only
 * recognises one. Resolving it means asking the domain's federation server,
 * which needs a resolver service (docs/ORION-DATA-REQUIREMENTS.md, R-IDN-1):
 * the explorer makes no request to a domain a visitor typed.
 */
export interface FederationAddress { name: string; domain: string }

const NAME = /^[^\s*<>,]{1,64}$/;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function federationAddress(value: string): FederationAddress | null {
  const text = value.trim(), star = text.indexOf("*");
  if (star < 1 || star !== text.lastIndexOf("*") || text.length > 320) return null;
  const name = text.slice(0, star), domain = text.slice(star + 1).toLowerCase();
  return NAME.test(name) && domain.length <= 253 && DOMAIN.test(domain) ? { name, domain } : null;
}

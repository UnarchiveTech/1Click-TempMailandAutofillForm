import { getRootDomain } from '@/utils/security/root-domain.js';
import { domainsShareRegistrableSite } from '@/utils/validation.js';
import { mailRemovedDomain } from './sender-brand-domain.js';

/**
 * Host to warn about before opening a verification link, or null when the link
 * goes back to the sender or to a site the user already signed up on.
 * A hint for the user, never an authorization boundary.
 */
export function unfamiliarLinkHost(
  url: string,
  sender: string,
  knownSites: readonly string[]
): string | null {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  const senderDomain = /@([^@\s<>"]+)>?\s*$/.exec(sender)?.[1]?.toLowerCase();
  // With no sender to compare against there is nothing to say.
  if (!senderDomain) return null;
  const senderRoot = getRootDomain(senderDomain);
  const expected = [senderRoot, mailRemovedDomain(senderRoot), ...knownSites];
  return expected.some((site) => site && domainsShareRegistrableSite(site, host)) ? null : host;
}

/**
 * An approved website reads mail through WebMCP, and that mail can hold another
 * service's sign-in or reset link. The site is given only links to itself.
 */
import { domainsShareSiteBoundary } from '@/utils/validation.js';

const HIDDEN = '[link hidden]';

// Anything with a scheme or "www.", and a bare "host.tld/path".
const LINK =
  /(?:\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.)[^\s<>"'`)\]}]+|(?<![@\p{L}\p{N}_.-])(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}\/[^\s<>"'`)\]}]*/giu;

/** `siteHost` is null for the extension's own calls, which see everything. */
export function isLinkVisibleTo(link: string, siteHost: string | null): boolean {
  if (!siteHost) return true;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      domainsShareSiteBoundary(url.hostname, siteHost)
    );
  } catch {
    return false;
  }
}

export function hideForeignLinks(text: string, siteHost: string | null): string {
  if (!siteHost) return text;
  return text.replace(LINK, (link) => (isLinkVisibleTo(link, siteHost) ? link : HIDDEN));
}

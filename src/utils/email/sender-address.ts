/** Extract a mailbox from an optional display-name From field; never interpret markup. */
export function senderAddress(from: string | undefined): string {
  const address = ((from || '').match(/<([^<>]+)>/)?.[1] || from || '').trim();
  // The last label excludes dots so only one split point can succeed (linear).
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@.]+$/.test(address) ? address.toLowerCase() : '';
}

/** The `Name` of a `Name <address>` From value, or ''. String scans only: a
 * regex with `.+?\s*<` is quadratic on a sender-controlled header. */
export function senderDisplayName(from: string | undefined): string {
  const value = (from || '').trimEnd();
  if (!value.endsWith('>')) return '';
  const open = value.indexOf('<', value.lastIndexOf('>', value.length - 2) + 1);
  if (open === -1 || open > value.length - 3) return '';
  return value.slice(0, open).trim();
}

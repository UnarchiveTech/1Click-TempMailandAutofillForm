/** Extract a mailbox from an optional display-name From field; never interpret markup. */
export function senderAddress(from: string | undefined): string {
  const address = ((from || '').match(/<([^<>]+)>/)?.[1] || from || '').trim();
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(address) ? address.toLowerCase() : '';
}

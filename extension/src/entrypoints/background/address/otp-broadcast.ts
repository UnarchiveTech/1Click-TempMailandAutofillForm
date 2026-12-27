/**
 * Background-to-content OTP delivery.
 *
 * A service worker's runtime.sendMessage targets extension contexts, not
 * arbitrary webpage content scripts. Use tabs.sendMessage for page listeners;
 * tabs without the content script (extension pages, restricted URLs, closed
 * frames) are expected to reject and are intentionally ignored.
 */

import { browser } from 'wxt/browser';
import { isTabRelatedToOtp } from '@/entrypoints/content/content-frame-gate.js';

export interface OtpBroadcastPayload {
  otp: string;
  sender?: string;
  senderName?: string;
  subject?: string;
  recipient?: string;
}

/**
 * Content only uses a code on a site related to its sender, so a tab whose URL
 * is visible and unrelated never needs to receive it. An unknown URL is sent.
 */
function mayUseOtp(url: string | undefined, sender: string | undefined): boolean {
  if (!url) return true;
  try {
    return isTabRelatedToOtp(new URL(url).hostname, sender || '');
  } catch {
    return false;
  }
}

/**
 * Codes waiting to be claimed. The broadcast reaches every frame of a tab, so it
 * carries only an id and the sender; the frame that wants the code asks for it
 * and is judged by the URL the browser reports for it.
 */
const offers = new Map<string, { payload: OtpBroadcastPayload; expiresAt: number }>();
const OFFER_TTL_MS = 60_000;

export function claimOtpOffer(offerId: string, frameUrl: string): OtpBroadcastPayload | null {
  const offer = offers.get(offerId);
  if (!offer || offer.expiresAt < Date.now() || !frameUrl) return null;
  return mayUseOtp(frameUrl, offer.payload.sender) ? offer.payload : null;
}

export async function broadcastOtpToTabs(payload: OtpBroadcastPayload): Promise<void> {
  let tabs: Array<{ id?: number; url?: string }>;
  try {
    // Enumerate EVERY tab. A `{ url: [...] }` query looks narrower but silently
    // returns nothing here: the url filter only matches tabs this extension
    // holds host permission for, and it holds none for arbitrary sites (only
    // provider hosts plus the one-site grants the autofill flows ask for). The
    // measured result was 0 targets with a signup tab wide open, so the live
    // OTP push never left the worker and every wait panel fell back to polling.
    // Delivery stays safe without the filter: a content script ignores fillOTP
    // unless a wait panel exists for a tab related to the sender or the site
    // opted in (see content-runtime), and tab-less listeners reject - each send
    // is settled independently below.
    tabs = await browser.tabs.query({});
  } catch {
    // Tab enumeration is best-effort; storage/latestOtp remains authoritative.
    return;
  }

  const now = Date.now();
  for (const [id, offer] of offers) if (offer.expiresAt < now) offers.delete(id);
  const offerId = crypto.randomUUID();
  offers.set(offerId, { payload, expiresAt: now + OFFER_TTL_MS });

  await Promise.allSettled(
    tabs
      .filter(
        (tab): tab is { id: number; url?: string } =>
          typeof tab.id === 'number' && mayUseOtp(tab.url, payload.sender)
      )
      .map((tab) =>
        browser.tabs.sendMessage(tab.id, {
          type: 'fillOTP',
          offerId,
          sender: payload.sender,
        })
      )
  );
}

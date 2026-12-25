/**
 * Background-to-content OTP delivery.
 *
 * A service worker's runtime.sendMessage targets extension contexts, not
 * arbitrary webpage content scripts. Use tabs.sendMessage for page listeners;
 * tabs without the content script (extension pages, restricted URLs, closed
 * frames) are expected to reject and are intentionally ignored.
 */

import { browser } from 'wxt/browser';

export interface OtpBroadcastPayload {
  otp: string;
  sender?: string;
  senderName?: string;
  subject?: string;
  recipient?: string;
}

export async function broadcastOtpToTabs(payload: OtpBroadcastPayload): Promise<void> {
  let tabs: Array<{ id?: number }>;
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

  await Promise.allSettled(
    tabs
      .filter((tab): tab is { id: number } => typeof tab.id === 'number')
      .map((tab) =>
        browser.tabs.sendMessage(tab.id, {
          type: 'fillOTP',
          ...payload,
        })
      )
  );
}

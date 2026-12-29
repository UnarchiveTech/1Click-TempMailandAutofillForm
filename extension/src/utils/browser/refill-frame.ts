import { browser } from 'wxt/browser';
import { hostMatchesDomainScope } from '@/utils/validation.js';

export interface FrameSurface {
  frameId: number;
  host: string;
  hasForm: boolean;
}

/**
 * The one frame a saved login may be sent to: on the login's site, preferring
 * the top frame, then any frame with a sign-in or signup field.
 */
export function pickRefillFrame(frames: FrameSurface[], domain: string): number | null {
  const onSite = frames.filter((frame) => hostMatchesDomainScope(frame.host, domain));
  const withForm = onSite.filter((frame) => frame.hasForm);
  const chosen =
    withForm.find((frame) => frame.frameId === 0) ??
    withForm[0] ??
    onSite.find((frame) => frame.frameId === 0);
  return chosen ? chosen.frameId : null;
}

export async function findRefillFrame(tabId: number, domain: string): Promise<number | null> {
  const results = await browser.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => ({
      host: window.location.hostname,
      hasForm: !!document.querySelector(
        'input[type="password"], input[type="email"], input[autocomplete~="username"]'
      ),
    }),
  });
  return pickRefillFrame(
    results.flatMap((entry) =>
      entry.result
        ? [{ ...(entry.result as Omit<FrameSurface, 'frameId'>), frameId: entry.frameId ?? 0 }]
        : []
    ),
    domain
  );
}

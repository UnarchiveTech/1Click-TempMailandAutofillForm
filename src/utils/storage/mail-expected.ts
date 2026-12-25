/**
 * Polling speed follows whether a message is likely on its way. A signal (an
 * address created, selected or typed into a page, the extension open, mail just
 * arriving) keeps the configured interval for a while; otherwise inboxes are
 * checked once a minute.
 */
import { browser } from 'wxt/browser';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

export const MAIL_EXPECTED_KEY = 'mailExpectedUntil';
export const MAIL_EXPECTED_WINDOW_MS = 10 * 60_000;
export const IDLE_POLL_MS = 60_000;
/** Signals closer together than this do not rewrite storage. */
const REFRESH_SLACK_MS = 60_000;

export function isMailExpected(expectedUntil: unknown, now = Date.now()): boolean {
  // A value further ahead than one window means the clock moved back.
  return (
    typeof expectedUntil === 'number' &&
    expectedUntil > now &&
    expectedUntil <= now + MAIL_EXPECTED_WINDOW_MS
  );
}

/**
 * The interval to schedule now. Idle never goes slower than a minute; a longer
 * (or disabled) interval is the user's own choice and is left alone.
 */
export function effectivePollInterval(
  configuredMs: number,
  expectedUntil: unknown,
  now = Date.now()
): number {
  if (configuredMs <= 0 || configuredMs >= IDLE_POLL_MS) return configuredMs;
  return isMailExpected(expectedUntil, now) ? configuredMs : IDLE_POLL_MS;
}

/** Best effort: a lost signal only means checking once a minute. */
export async function markMailExpected(now = Date.now()): Promise<void> {
  try {
    const stored = await browser.storage.local.get([MAIL_EXPECTED_KEY]);
    const until = stored[MAIL_EXPECTED_KEY];
    const next = now + MAIL_EXPECTED_WINDOW_MS;
    if (typeof until === 'number' && until > next - REFRESH_SLACK_MS && until <= next) return;
    await writeWithRetry({ [MAIL_EXPECTED_KEY]: next });
  } catch {
    /* storage unavailable */
  }
}

/** An extension page on screen counts as waiting for mail. */
export function watchUiPresence(doc: Document = document): void {
  const signal = () => {
    if (doc.visibilityState === 'visible') void markMailExpected();
  };
  signal();
  doc.addEventListener('visibilitychange', signal);
  setInterval(signal, REFRESH_SLACK_MS);
}

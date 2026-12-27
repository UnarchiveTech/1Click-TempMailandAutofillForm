import { writable } from 'svelte/store';
import type { ClipboardPurgeRecord } from './clipboard.js';

/** One shell controller publishes status; mailbox panels only display it.
 * The controller clears the record on teardown and on verified queue removal. */
export const clipboardCountdownStatus = writable<{
  latest: ClipboardPurgeRecord | undefined;
  now: number;
}>({ latest: undefined, now: Date.now() });

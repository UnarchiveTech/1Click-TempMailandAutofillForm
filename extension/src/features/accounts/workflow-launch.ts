import { writable } from 'svelte/store';

/** App-context only. A palette action opens a review; it never executes a step. */
export const workflowLaunchRequest = writable<{ id: string; queuedRequestKey?: string } | null>(
  null
);

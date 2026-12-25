import { writable } from 'svelte/store';

/**
 * A ticking time store: emits the current epoch time (ms) once per second.
 * Lazy by design - the interval only runs while the document is visible and
 * at least one component is subscribed. Returning to the tab refreshes it
 * immediately; provider scheduling uses background alarms, not this UI clock.
 */
const timeStore = writable(Date.now(), (set) => {
  // Freshen immediately on activation so a late-mounting component never
  // sees the module-load timestamp.
  set(Date.now());
  let interval: ReturnType<typeof setInterval> | undefined;
  const syncVisibility = () => {
    if (interval !== undefined) clearInterval(interval);
    interval = undefined;
    if (typeof document !== 'undefined' && document.hidden) return;
    set(Date.now());
    interval = setInterval(() => set(Date.now()), 1000);
  };
  syncVisibility();
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', syncVisibility);
  return () => {
    if (interval !== undefined) clearInterval(interval);
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', syncVisibility);
  };
});

/** Shared ticking clock - subscribe reactively with `$timeStore` in components. */
export function useCurrentTime() {
  return timeStore;
}

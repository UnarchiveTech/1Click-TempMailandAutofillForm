/** The backing object may be a Svelte reactive proxy; getters retain its reads. */
export interface LazyComponentState<T> {
  readonly component: T | null;
  readonly failed: boolean;
  /** Observe readiness without starting an unused import. */
  readonly resolved: boolean;
}

/** Start one import on first consumption, rather than every owner mount. */
export function createLazyComponentState<T>(
  loader: () => Promise<{ default: T }>,
  state: { component: T | null; failed: boolean }
): LazyComponentState<T> {
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    // Imports normally return a promise. Normalize synchronous loader failure
    // too, without writing reactive state during a template's getter read.
    void Promise.resolve()
      .then(loader)
      .then((module) => {
        state.component = module.default;
      })
      .catch((error) => {
        state.failed = true;
        console.error('[lazy-view] failed to load view chunk:', error);
      });
  };
  return {
    get resolved() {
      return state.component !== null;
    },
    get component() {
      start();
      return state.component;
    },
    get failed() {
      start();
      return state.failed;
    },
  };
}

/** Coalesce layout requests while allowing one follow-up for settling DOM changes. */
export function createFrameCoalescer(callback: () => void) {
  let frame: number | null = null;
  let settle = false;
  let disposed = false;

  function schedule() {
    if (disposed || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (disposed) return;
      const needsSettle = settle;
      settle = false;
      callback();
      if (needsSettle) schedule();
    });
  }

  return {
    schedule,
    scheduleSettled() {
      if (disposed) return;
      settle = true;
      schedule();
    },
    dispose() {
      disposed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      settle = false;
    },
  };
}

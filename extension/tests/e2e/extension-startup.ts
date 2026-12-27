/** Retry only fresh test-browser startup, disposing every failed context. */
export async function startReadyContext<T>(
  open: () => Promise<T>,
  ready: (context: T) => Promise<void>,
  dispose: (context: T) => Promise<void>,
  attempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    let context: T;
    try {
      context = await open();
    } catch (error) {
      lastError = error;
      continue;
    }
    try {
      await ready(context);
      return context;
    } catch (error) {
      lastError = error;
      await dispose(context);
    }
  }
  throw new Error(`Extension browser failed to start after ${attempts} attempts`, {
    cause: lastError,
  });
}

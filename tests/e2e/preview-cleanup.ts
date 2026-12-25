async function closesWithin(close: () => Promise<void>, deadlineMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      close().then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), deadlineMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Each preview worker owns one context at a time, so it can retire a browser
 * that stops responding during context teardown. */
export async function closePreviewContext(
  closeContext: () => Promise<void>,
  closeBrowser: () => Promise<void>,
  deadlineMs = 15_000
): Promise<void> {
  if (await closesWithin(closeContext, deadlineMs)) return;
  if (!(await closesWithin(closeBrowser, deadlineMs))) {
    throw new Error('Preview browser did not close after its context teardown timed out');
  }
}

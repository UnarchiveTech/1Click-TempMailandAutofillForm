/** Helpers shared by the appearance*.cross.ts files. */
import type { TestExtensionPage } from 'extkitjs';

/** Runs a function in the page with one JSON argument. */
export function run<R, A = undefined>(
  page: TestExtensionPage,
  fn: (arg: A) => R | Promise<R>,
  arg?: A
): Promise<R> {
  return page.evaluate<R>(`(${fn})(${JSON.stringify(arg) ?? ''})`);
}

export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean) {
  const deadline = Date.now() + 8000;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(`Timed out, last value: ${JSON.stringify(value)}`);
    await Bun.sleep(100);
  }
}

export const goto = async (page: TestExtensionPage, path: string) => {
  const origin = await page.evaluate<string>('location.origin');
  await page.goto(`${origin}/${path}`);
};

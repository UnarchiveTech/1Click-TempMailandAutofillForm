/** File-level parallelism is restricted to scenarios reviewed for shared OS resources. */
const PARALLEL_SAFE_FILES = new Set([
  'tests/e2e/mailbox-search-screen.e2e.ts',
  'tests/e2e/strip-dock.e2e.ts',
]);

export function nativeWorkerArgs(
  project: string,
  files: readonly string[],
  setting?: string,
  isolatedClipboard = false
): string[] {
  if (!setting || project !== 'extension-chrome') return [];
  if (!/^[1-9]\d*$/.test(setting) || Number(setting) > 4) {
    throw new Error('E2E_NATIVE_WORKERS must be an integer between 1 and 4');
  }
  if (
    Number(setting) > 1 &&
    !isolatedClipboard &&
    files.some((file) => !PARALLEL_SAFE_FILES.has(file))
  ) {
    throw new Error('Parallel native workers require files reviewed for shared OS resources');
  }
  return [`--workers=${setting}`];
}

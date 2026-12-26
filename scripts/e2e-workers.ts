/**
 * e2e-workers.ts - Playwright worker count for this machine.
 *
 * 60% of the logical cores, capped at one browser per 2 GiB of RAM. CI stays at
 * 1. Set E2E_WORKERS to override.
 */
import { availableParallelism, totalmem } from 'node:os';

export function e2eWorkers(): number {
  const override = Number(process.env.E2E_WORKERS);
  if (Number.isInteger(override) && override > 0) return override;
  if (process.env.CI) return 1;
  const byCpu = Math.floor(availableParallelism() * 0.6);
  const byMemory = Math.floor(totalmem() / (2 * 1024 ** 3));
  return Math.max(1, Math.min(byCpu, byMemory));
}

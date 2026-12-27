import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

export default class TimingReporter implements Reporter {
  private started = Date.now();
  private attempts: {
    file: string;
    project: string;
    title: string;
    durationMs: number;
    retry: number;
    status: string;
  }[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    this.attempts.push({
      file: relative(process.cwd(), test.location.file).replace(/\\/g, '/'),
      project: test.parent.project()?.name ?? 'unknown',
      title: test.titlePath().slice(2).join(' > '),
      durationMs: result.duration,
      retry: result.retry,
      status: result.status,
    });
  }

  onEnd(result: FullResult) {
    const totals = new Map<string, number>();
    for (const attempt of this.attempts) {
      const key = `${attempt.project} ${attempt.file}`;
      totals.set(key, (totals.get(key) ?? 0) + attempt.durationMs);
    }
    const files = [...totals]
      .map(([file, durationMs]) => ({ file, durationMs }))
      .sort((a, b) => b.durationMs - a.durationMs);
    const report = {
      status: result.status,
      wallTimeMs: Date.now() - this.started,
      files,
      attempts: this.attempts,
    };
    console.log('\nSlowest test files (sum of attempts):');
    for (const file of files.slice(0, 10))
      console.log(`  ${(file.durationMs / 1000).toFixed(1)}s ${file.file}`);
    const output = process.env.E2E_TIMING_OUTPUT;
    if (output) {
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
    }
  }
}

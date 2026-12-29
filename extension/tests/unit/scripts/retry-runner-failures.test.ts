import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { retryDecision } from '../../../../scripts/tools/retry-runner-failures';

const lost = {
  name: 'Safari',
  conclusion: 'failure',
  annotations: ['The hosted runner lost communication with the server.'],
};
const broken = {
  name: 'unit-tests',
  conclusion: 'failure',
  annotations: ['Process completed with exit code 1.'],
};
const summary = { name: 'validate', conclusion: 'failure', annotations: [] };

describe('retryDecision', () => {
  test('retries when only the runner failed, ignoring the summary job', () => {
    expect(retryDecision('a', 'a', [lost, summary]).retry).toBe(true);
  });

  test('never retries after new commits', () => {
    expect(retryDecision('a', 'b', [lost]).retry).toBe(false);
  });

  test('never retries when any job failed on its own', () => {
    expect(retryDecision('a', 'a', [lost, broken]).retry).toBe(false);
  });

  test('a cancelled job without a runner message is left alone', () => {
    const cancelled = { name: 'e2e', conclusion: 'cancelled', annotations: [] };
    expect(retryDecision('a', 'a', [cancelled]).retry).toBe(false);
  });

  test('does nothing without a failed job', () => {
    expect(retryDecision('a', 'a', [summary]).retry).toBe(false);
  });
});

test('the workflow watches workflows by their real names and stops at two retries', () => {
  const read = (file: string) =>
    Bun.YAML.parse(readFileSync(`../.github/workflows/${file}`, 'utf8')) as {
      name: string;
      on: { workflow_run: { workflows: string[] } };
      jobs: { retry: { if: string } };
    };
  const retry = read('retry-runner-failures.yml');
  expect(retry.on.workflow_run.workflows).toEqual([
    read('pr-validation.yml').name,
    read('safari-smoke.yml').name,
  ]);
  expect(retry.jobs.retry.if).toContain('run_attempt < 3');
});

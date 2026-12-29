#!/usr/bin/env bun

/**
 * Used by retry-runner-failures.yml: re-runs the failed jobs of a run only when
 * every failure was the runner's and the branch has not moved since. A failing
 * test or build is never retried.
 */

/** GitHub's own wording for a machine that was lost or never arrived. */
const RUNNER_MESSAGES = [
  /hosted runner lost communication/i,
  /runner has received a shutdown signal/i,
  /was not acquired by (a )?runner/i,
  /hosted runner encountered an error/i,
];

/** Only reports the other jobs' results, so its failure says nothing itself. */
const SUMMARY_JOBS = ['validate'];

export interface FailedJob {
  name: string;
  conclusion: string;
  annotations: string[];
}

export function retryDecision(sha: string, latest: string, jobs: FailedJob[]) {
  if (sha !== latest) return { retry: false, reason: 'The branch has new commits.' };
  const failed = jobs.filter(
    (job) =>
      !['success', 'skipped', 'neutral'].includes(job.conclusion) &&
      !SUMMARY_JOBS.includes(job.name)
  );
  if (failed.length === 0) return { retry: false, reason: 'No failed job to retry.' };
  const real = failed.filter(
    (job) => !job.annotations.some((text) => RUNNER_MESSAGES.some((known) => known.test(text)))
  );
  if (real.length > 0) {
    return {
      retry: false,
      reason: `Not a runner failure: ${real.map((job) => job.name).join(', ')}`,
    };
  }
  return {
    retry: true,
    reason: `Runner failure only: ${failed.map((job) => job.name).join(', ')}`,
  };
}

function gh(...args: string[]): string {
  const result = Bun.spawnSync(['gh', ...args], { stdout: 'pipe', stderr: 'inherit' });
  if (result.exitCode !== 0) throw new Error(`gh ${args.join(' ')} failed`);
  return result.stdout.toString();
}

/** One JSON value per line, across every page. */
function ghLines(path: string, filter: string) {
  return gh('api', '--paginate', path, '--jq', filter)
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

if (import.meta.main) {
  const { GITHUB_REPOSITORY: repo, HEAD_REPOSITORY, HEAD_BRANCH, HEAD_SHA, RUN_ID } = process.env;
  if (!repo || !HEAD_REPOSITORY || !HEAD_BRANCH || !HEAD_SHA || !RUN_ID) {
    throw new Error('Missing the run details in the environment');
  }
  const jobs: FailedJob[] = ghLines(
    `repos/${repo}/actions/runs/${RUN_ID}/jobs?filter=latest&per_page=100`,
    '.jobs[] | {id, name, conclusion}'
  )
    .filter((job) => !['success', 'skipped', 'neutral'].includes(job.conclusion))
    .map((job) => ({
      name: job.name,
      conclusion: job.conclusion,
      // A job's id is also its check run's id.
      annotations: ghLines(
        `repos/${repo}/check-runs/${job.id}/annotations`,
        '.[] | .message | tojson'
      ),
    }));
  // Read last, so the gap between this check and the re-run is as short as possible.
  const latest = gh(
    'api',
    `repos/${HEAD_REPOSITORY}/commits/${HEAD_BRANCH}`,
    '--jq',
    '.sha'
  ).trim();
  const { retry, reason } = retryDecision(HEAD_SHA, latest, jobs);
  console.log(reason);
  if (retry) gh('run', 'rerun', RUN_ID, '--failed', '--repo', repo);
}

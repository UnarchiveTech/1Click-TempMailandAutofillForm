import { readFileSync } from 'node:fs';
import { nativeWorkerArgs } from './e2e-native-workers';
import { SHARDS } from './e2e-shard-plan';

const [project, shardText] = process.argv.slice(2);
const shard = Number(shardText);
const plan = JSON.parse(
  readFileSync(process.env.E2E_PLAN_PATH || '.wxt/e2e-plan/plan.json', 'utf8')
);
const files = plan[project]?.[shard - 1]?.files;
if (
  !Number.isInteger(shard) ||
  shard < 1 ||
  shard > (SHARDS[project as keyof typeof SHARDS] ?? 0) ||
  !Array.isArray(files) ||
  files.length === 0 ||
  files.some((file) => typeof file !== 'string' || !/^tests\/e2e\/[\w./-]+\.e2e\.ts$/.test(file))
) {
  throw new Error('Invalid or empty browser shard plan');
}
const config =
  project === 'extension-chrome' ? 'playwright.config.ts' : 'playwright.mirror.config.ts';
const args = files.map((file: string) => `${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const workers = nativeWorkerArgs(
  project,
  files,
  process.env.E2E_NATIVE_WORKERS,
  process.env.E2E_ISOLATE_CLIPBOARD === '1' &&
    process.platform === 'linux' &&
    process.env.E2E_NATIVE_HEADLESS !== '1'
);
const result = Bun.spawnSync(
  [
    'node',
    'node_modules/@playwright/test/cli.js',
    'test',
    '--config',
    config,
    `--project=${project}`,
    ...workers,
    ...args,
  ],
  { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }
);
process.exit(result.exitCode ?? 1);

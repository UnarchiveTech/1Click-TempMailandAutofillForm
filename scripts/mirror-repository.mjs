import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const MAIN = 'refs/heads/main';
const TAGS = 'refs/tags/';
const OBJECT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const REPOSITORY_PATH = /^(?:[a-z\d_][a-z\d_.-]*\/)+[a-z\d_][a-z\d_.-]*\.git$/i;
const script = fileURLToPath(import.meta.url);

function git(args, env = process.env) {
  const result = spawnSync('git', args, { encoding: 'utf8', env, timeout: 120_000 });
  if (result.error) throw result.error;
  return result;
}

function requireSuccess(result, action) {
  if (result.status !== 0) {
    throw new Error(`${action} failed${result.stderr.trim() ? `: ${result.stderr.trim()}` : ''}`);
  }
  return result.stdout.trim();
}

// Git runs this helper only for the explicitly configured HTTPS repository.
// Only `get` returns values. Git's `store` and `erase` calls never persist them.
async function provideCredential(operation) {
  if (operation !== 'get') return;
  const fields = new Map();
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line) break;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    fields.set(line.slice(0, separator), line.slice(separator + 1));
  }
  const {
    MIRROR_AUTH_REPO: repo,
    MIRROR_AUTH_USER: username,
    MIRROR_AUTH_TOKEN: token,
  } = process.env;
  if (
    repo &&
    username &&
    token &&
    !/[\r\n]/.test(username + token) &&
    fields.get('protocol') === 'https' &&
    `${fields.get('host')}/${fields.get('path')}` === repo
  ) {
    process.stdout.write(`username=${username}\npassword=${token}\n\n`);
  }
}

function openRemote(value, host, username, token, local) {
  if (local) return { url: realpathSync(value), run: git };
  const repo = value.replace(/^https:\/\//, '');
  if (!repo.startsWith(`${host}/`) || !REPOSITORY_PATH.test(repo.slice(host.length + 1))) {
    throw new Error(`Expected a clean Git HTTPS URL on ${host}`);
  }
  if (!username || !token) throw new Error(`Missing Git credentials for ${host}`);
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_TRACE_REDACT: '1',
    GIT_ASKPASS: '',
    MIRROR_HELPER: script,
    MIRROR_AUTH_REPO: repo,
    MIRROR_AUTH_USER: username,
    MIRROR_AUTH_TOKEN: token,
  };
  delete env.MIRROR_SOURCE_TOKEN;
  delete env.MIRROR_TARGET_TOKEN;
  delete env.CI_JOB_TOKEN;
  delete env.GITHUB_TOKEN;
  delete env.FORGEJO_TOKEN;
  return {
    url: `https://${repo}`,
    run: (args) =>
      git(
        [
          '-c',
          'credential.helper=',
          '-c',
          'credential.helper=!node "$MIRROR_HELPER" credential',
          '-c',
          'credential.useHttpPath=true',
          '-c',
          'http.extraHeader=',
          '-c',
          'http.followRedirects=false',
          ...args,
        ],
        env
      ),
  };
}

function refsAt(remote, ...patterns) {
  const result = remote.run(['ls-remote', '--refs', '--exit-code', remote.url, ...patterns]);
  if (result.status === 2) return new Map();
  const lines = requireSuccess(result, 'Read remote refs').split('\n').filter(Boolean);
  return new Map(
    lines.map((line) => {
      const [id, ref] = line.trimEnd().split('\t');
      if (!OBJECT_ID.test(id) || !ref) throw new Error('Invalid Git ref response');
      return [ref, id];
    })
  );
}

function fetchRef(remote, ref) {
  requireSuccess(
    remote.run([
      'fetch',
      '--no-tags',
      '--no-prune',
      '--no-recurse-submodules',
      '--no-auto-maintenance',
      remote.url,
      ref,
    ]),
    `Fetch ${ref}`
  );
  return requireSuccess(git(['rev-parse', '--verify', 'FETCH_HEAD']), 'Read fetched object');
}

function isAncestor(older, newer) {
  const result = git(['merge-base', '--is-ancestor', older, newer]);
  if (result.status === 1) return false;
  requireSuccess(result, 'Compare branch history');
  return true;
}

function checkRef(ref) {
  if (ref !== MAIN && !ref.startsWith(TAGS)) throw new Error(`Unsupported mirror ref ${ref}`);
  requireSuccess(git(['check-ref-format', ref]), 'Validate mirror ref');
}

function syncRef({ source, target, mode, origin, ref, expected }) {
  checkRef(ref);
  const sourceId = refsAt(source, ref).get(ref);
  if (!sourceId || (ref === MAIN && expected && sourceId !== expected)) {
    console.log(`Skipped deleted or superseded ref ${ref}`);
    return;
  }
  const targetId = refsAt(target, ref).get(ref);
  if (targetId === sourceId) {
    console.log(`Already synced ${ref} at ${sourceId}`);
    return;
  }
  if (
    fetchRef(source, ref) !== sourceId ||
    (expected &&
      expected !== sourceId &&
      requireSuccess(git(['rev-parse', '--verify', `${sourceId}^{}`]), 'Read peeled tag') !==
        expected)
  ) {
    console.log(`Skipped superseded ref ${ref}`);
    return;
  }
  if (ref.startsWith(TAGS) && targetId) {
    throw new Error(`Conflicting tag ${ref}: source ${sourceId}, destination ${targetId}`);
  }
  if (mode !== 'outbound' && ref.startsWith(`${TAGS}v`)) {
    console.log(
      `Release review required for ${ref} at ${sourceId}. A GitHub maintainer must verify and publish it.`
    );
    return;
  }

  let destination = ref;
  if (ref === MAIN && mode === 'review') {
    if (targetId && isAncestor(sourceId, fetchRef(target, ref))) {
      console.log(`Already integrated ${ref} at ${sourceId}`);
      return;
    }
    destination = `refs/heads/mirror-import/${origin}/main`;
    if (refsAt(target, destination).get(destination) === sourceId) {
      console.log(`Already queued ${destination} at ${sourceId}`);
      return;
    }
  }

  if (refsAt(source, ref).get(ref) !== sourceId) {
    console.log(`Skipped deleted or superseded ref ${ref}`);
    return;
  }
  const push = target.run([
    'push',
    '--no-follow-tags',
    '--recurse-submodules=no',
    '--no-signed',
    target.url,
    `${sourceId}:${destination}`,
  ]);
  if (push.status === 0) {
    console.log(`Synced ${ref} to ${destination} at ${sourceId}`);
    if (destination !== ref)
      console.log(`Open or update the GitHub pull request from ${destination.slice(11)} to main.`);
    return;
  }

  const current = refsAt(target, destination).get(destination);
  const currentBranch =
    current && current !== sourceId && ref === MAIN ? fetchRef(target, destination) : null;
  if (current === sourceId || (currentBranch && isAncestor(sourceId, currentBranch))) {
    console.log(`Already synced ${destination} at or beyond ${sourceId}`);
    return;
  }
  if (current && ref.startsWith(TAGS)) {
    throw new Error(`Conflicting tag ${ref}: source ${sourceId}, destination ${current}`);
  }
  if (currentBranch && !isAncestor(currentBranch, sourceId)) {
    throw new Error(`Diverged ${destination}: source ${sourceId}, destination ${currentBranch}`);
  }
  requireSuccess(push, `Push ${destination} from ${sourceId} (destination ${current ?? 'absent'})`);
}

function main(args) {
  const local = args[0] === '--local';
  const [mode, ref, expected] = local ? args.slice(1) : args;
  const env = process.env;
  const {
    MIRROR_SOURCE_HOST: sourceHost,
    MIRROR_TARGET_HOST: targetHost,
    MIRROR_SOURCE_REPO: sourceRepo,
    MIRROR_TARGET_REPO: targetRepo,
  } = env;

  if (!mode || mode === 'off') {
    console.log('Mirroring disabled');
    return;
  }
  if (
    !/^(outbound:github\.com:(gitlab\.com|codeberg\.org)|(direct|review):(gitlab\.com|codeberg\.org):github\.com)$/.test(
      `${mode}:${sourceHost}:${targetHost}`
    )
  ) {
    throw new Error('Invalid mirror direction or mode');
  }
  if (!ref || (expected && !OBJECT_ID.test(expected))) throw new Error('Invalid mirror event');
  if (!sourceRepo || !targetRepo || (!local && !env.MIRROR_TARGET_TOKEN)) {
    console.log(`Mirroring disabled for ${targetHost}. Configure its repository and credentials.`);
    return;
  }

  const source = openRemote(
    sourceRepo,
    sourceHost,
    env.MIRROR_SOURCE_USER,
    env.MIRROR_SOURCE_TOKEN,
    local
  );
  const target = openRemote(
    targetRepo,
    targetHost,
    env.MIRROR_TARGET_USER,
    env.MIRROR_TARGET_TOKEN,
    local
  );
  const options = { source, target, mode, origin: sourceHost.split('.')[0] };
  if (ref !== '--reconcile') {
    syncRef({ ...options, ref, expected });
    return;
  }
  if (mode !== 'outbound') throw new Error('Full reconciliation runs from GitHub');
  const failures = [];
  for (const candidate of refsAt(source, MAIN, `${TAGS}*`).keys()) {
    try {
      syncRef({ ...options, ref: candidate });
    } catch (error) {
      failures.push(error.message);
    }
  }
  if (failures.length) throw new Error(failures.join('\n'));
}

try {
  if (process.argv[2] === 'credential') await provideCredential(process.argv[3]);
  else main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

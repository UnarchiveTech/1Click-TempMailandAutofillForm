/** Export public declarative lock data to docs-2 only; never install or load packages. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../..');
const repository = dirname(root);
const source = readFileSync(join(repository, 'bun.lock'));
const manifestSource = readFileSync(join(repository, 'package.json'));
const manifest = JSON.parse(manifestSource.toString('utf8'));
const parser = (Bun as unknown as { JSONC?: { parse?: (input: string) => unknown } }).JSONC?.parse;
if (!parser)
  throw new Error(
    'Documentation lock export requires a Bun runtime with JSONC.parse; no install or fallback source execution was attempted.'
  );
const lock = parser(source.toString('utf8')) as {
  packages: Record<string, unknown>;
  workspaces: Record<string, Record<string, unknown>>;
  overrides?: Record<string, string>;
  lockfileVersion: number;
  configVersion: number;
};
if (
  !lock ||
  typeof lock !== 'object' ||
  Array.isArray(lock) ||
  !lock.packages ||
  !lock.workspaces
) {
  throw new Error('Unexpected lock data shape; review before exporting.');
}
// This export is deliberately limited to the current public-registry lock.
// Refuse URL-bearing/custom registry/credential data instead of leaking it.
function checkPublicData(value: unknown): void {
  if (typeof value === 'string') {
    if (value.includes('://') || /(?:_authToken|password|token)\s*=/i.test(value)) {
      throw new Error(
        'Lock export encountered URL/credential-shaped data. Review and redact explicitly before documenting a different lock.'
      );
    }
  } else if (Array.isArray(value)) {
    for (const item of value) checkPublicData(item);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      checkPublicData(key);
      checkPublicData(item);
    }
  }
}
checkPublicData(lock);
checkPublicData(manifest);
for (const tuple of Object.values(lock.packages) as unknown[]) {
  if (
    !Array.isArray(tuple) ||
    typeof tuple[0] !== 'string' ||
    tuple[1] !== '' ||
    !/^(?:@[\w.-]+\/)?[\w.-]+@\d[^\s]*$/.test(tuple[0])
  ) {
    throw new Error(
      'Lock contains a nonstandard/public-registry tuple. Review before exporting; no tuple was skipped.'
    );
  }
}
const workspace = lock.workspaces[''];
for (const group of ['dependencies', 'devDependencies']) {
  if (JSON.stringify(workspace[group]) !== JSON.stringify(manifest[group])) {
    throw new Error(
      `Root ${group} differs between manifest and lock; document/reconcile current evidence before export.`
    );
  }
}
if (JSON.stringify(lock.overrides ?? {}) !== JSON.stringify(manifest.overrides ?? {})) {
  throw new Error('Manifest/lock overrides differ; no export performed.');
}
const exact = `${JSON.stringify(lock, null, 2)}\n`;
const exactManifest = `${JSON.stringify(manifest, null, 2)}\n`;
const direct = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).map(
  ([name, range]) => {
    const tuple = lock.packages[name];
    if (!Array.isArray(tuple))
      throw new Error(`Direct dependency has no top-level lock tuple: ${name}`);
    return { name, declared: range, resolvedIdentity: tuple[0], integrity: tuple[3] ?? null };
  }
);
const provenance = {
  source: 'bun.lock',
  sourceSha256: createHash('sha256').update(source).digest('hex'),
  artifact: '04-engineering/Dependency-Lock.json',
  artifactSha256: createHash('sha256').update(exact).digest('hex'),
  packageManifest: {
    source: 'package.json',
    sourceSha256: createHash('sha256').update(manifestSource).digest('hex'),
    artifact: '04-engineering/Package-Manifest.json',
    artifactSha256: createHash('sha256').update(exactManifest).digest('hex'),
    qualification:
      'Every parsed manifest property retained, including type/sideEffects/prepare/scripts/aliases/overrides; public configuration data, not application source.',
  },
  packageTupleCount: Object.keys(lock.packages).length,
  directDependencyCount: direct.length,
  lockfileVersion: lock.lockfileVersion,
  configVersion: lock.configVersion,
  exactDataComparison:
    'Every parsed field and nested package-path tuple retained; only JSONC formatting/trailing commas normalized to standard JSON.',
  qualification:
    'Public declarative dependency metadata, not copied application code or installed package contents. No install, lifecycle hook, network request, build, test or native package execution. Lock does not prove node_modules consistency, registry availability or reproducible pixels/binaries.',
  directDependencies: direct,
};
writeFileSync(join(root, '04-engineering/Dependency-Lock.json'), exact);
writeFileSync(join(root, '04-engineering/Package-Manifest.json'), exactManifest);
writeFileSync(
  join(root, '04-engineering/Dependency-Lock-Provenance.json'),
  `${JSON.stringify(provenance, null, 2)}\n`
);
console.log(
  JSON.stringify(
    {
      packageTupleCount: provenance.packageTupleCount,
      directDependencyCount: direct.length,
      lockfileVersion: lock.lockfileVersion,
      allParsedFieldsRetained: JSON.stringify(JSON.parse(exact)) === JSON.stringify(lock),
    },
    null,
    2
  )
);

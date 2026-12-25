/** Documentation accounting and retained public test inputs only. No application/test execution. */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import type { IndexedFile, OwnershipReport, RepositoryInventory } from './evidence-types.js';

const root = resolve(import.meta.dir, '../..');
const repo = resolve(root, '..');
const bytes = readFileSync(resolve(root, '05-traceability/evidence/repository-inventory.json'));
const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const fingerprint = hash(bytes);
if (fingerprint !== '1a0801c9005cc4961b47095fe2c2ad194601a2b36a80aebfc6f051bcae492602')
  throw new Error('Reconcile changed inventory before accounting');
const inventory: RepositoryInventory = JSON.parse(bytes.toString('utf8'));
const helpers: OwnershipReport = JSON.parse(
  readFileSync(resolve(root, '05-traceability/evidence/helper-semantic-ownership.json'), 'utf8')
);
const tests: OwnershipReport = JSON.parse(
  readFileSync(resolve(root, '05-traceability/evidence/test-semantic-ownership.json'), 'utf8')
);
if (helpers.sourceInventorySha256 !== fingerprint || tests.sourceInventorySha256 !== fingerprint)
  throw new Error('Ownership snapshot mismatch');
const helperOwners = new Map(helpers.rows.map((row) => [row.source, row.primary.document]));
const testOwners = new Map(tests.rows.map((row) => [row.source, row.primary.document]));
const componentOwners = new Map<string, string>();
const ledger = readFileSync(resolve(root, '05-traceability/Semantic-Coverage.md'), 'utf8');
for (const match of ledger.matchAll(
  /^\|\s*\[CMP-[^\n]+?\|\s*(src\/[^|]+\.svelte)\s*\|\s*\[[^\]]+\]\(\.\.\/([^)]+)\)/gm
))
  componentOwners.set(match[1].trim(), match[2]);
if (componentOwners.size !== 123)
  throw new Error(`Component ledger parse: ${componentOwners.size}`);

const scriptOwners = new Map<string, string>();
function scripts(owner: string, names: string) {
  for (const name of names.split(/\s+/).filter(Boolean)) {
    const path = `scripts/${name}`;
    if (scriptOwners.has(path)) throw new Error(`Duplicate script owner ${path}`);
    scriptOwners.set(path, `04-engineering/${owner}.md`);
  }
}
scripts(
  'Historical-Codemods-and-Diagnostic-Tools',
  'add-mock-restore.ts analyze-auto-imports.ts migrate-auto-imports.ts migrate-utils-layout.ts measure-coalescing.ts mcp-debug-extension.ts icu-plural-spike.ts'
);
scripts(
  'Build-Freshness-and-Visual-Audit-Models',
  'audit-row-surfaces.ts audit-z-layers.ts check-stale-builds.ts'
);
scripts(
  'Audit-Version-and-Type-Coverage',
  'audit.ts check-version-parity.ts check-tsconfig-coverage.ts git.ts'
);
scripts(
  'Icon-References-and-Vocabulary-Registry',
  'check-icon-references.ts shared-vocabularies.ts baselines/icon-reference.txt'
);
scripts('Vocabulary-Carrier-and-Table-Audit', 'check-vocabulary-fields.ts');
scripts(
  'Storage-Cache-and-Undo-Audits',
  'check-stale-caches.ts check-storage-namespace-drift.ts check-storage-rmw.ts check-suppressions.ts check-undo-guards.ts baselines/stale-caches.txt baselines/storage-rmw.txt baselines/suppressions.txt baselines/undo-guards.txt'
);
scripts(
  'Locale-Artifact-and-Reference-Contracts',
  'check-locale-key-references.ts check-unused-locales.ts generate-locale-messages.ts mirror-locales.ts baselines/locale-key.txt'
);
scripts(
  'Locale-Quality-and-Plural-Audits',
  'check-plural-keys.ts check-terminology-drift.ts check-translations.ts'
);
scripts('Text-Localization-Audit', 'check-hardcoded-english.ts');
scripts(
  'UI-Source-Audit-Contracts',
  'check-avatar-sizes.ts check-layer-tokens.ts check-pseudo-overlays.ts check-state-layers.ts check-ui-typography.ts'
);
scripts(
  'Protocol-and-Test-Hygiene-Audits',
  'check-message-types.ts check-mock-restore.ts check-nav-flags.ts check-providers.ts'
);
scripts('Source-Discovery-and-Classification', 'source-files.ts source-lexer.ts');
scripts('Branch-Protection-Policy', 'check-branch-protection.ts enforce-branch-protection.ts');
scripts(
  'Locale-Graph-and-Palette-Generation',
  'check-i18n-fit.ts generate-background-locales.ts generate-content-theme.ts generate-theme.ts'
);
scripts(
  'Localization-Build-and-Fit',
  'i18n-fit/i18n-fit-budgets.ts i18n-fit/i18n-fit-metrics.ts i18n-fit/i18n-fit-scan.ts vite/packed-locales.ts'
);
scripts(
  'Responsive-Layout-Preview-Toolchain',
  'check-responsive-button-layout-firefox.ts check-responsive-button-layout-visual.ts generate-responsive-button-layout-module.ts'
);
scripts(
  'Supporting-Servers-Docs-and-Release-Tools',
  'bump-version.ts demo-server.ts docs-build.ts docs-check-links.ts docs-preview.ts package-safari.ts profile-cpu-summary.ts serve-static.ts'
);
scripts('Web-Demo-and-Browser-Identity-Assertions', 'build-web-demo.ts serve-web-demo.ts');
scripts('Native-Browser-Glyph-and-Live-Test-Contracts', 'e2e-firefox.ts');
scripts('Navbar-and-Tag-Native-Probes', 'nav-shot.ts tag-merge-shot.ts');
scripts('Row-Selection-Pixel-Probe', 'row-selection-shot.ts');
scripts('Technical-Specification', 'selenium-webdriver.d.ts');

const support = new Map<string, string>();
function testSupport(owner: string, paths: string) {
  for (const path of paths.split(/\s+/).filter(Boolean))
    support.set(`tests/${path}`, `04-engineering/${owner}.md`);
}
testSupport(
  'Browser-Preview-Transport-and-Assertions',
  'e2e/closed-shadow-probe.ts e2e/fixtures.ts e2e/mirror-reporter.ts e2e/preview-harness.ts e2e/seed.ts e2e/README.md e2e/MIRROR_RESULTS.md'
);
testSupport(
  'Native-Browser-Glyph-and-Live-Test-Contracts',
  'e2e/assets/README.md e2e/assets/roboto-latin-700-normal.woff2 live/authorization.ts live/content-controls.ts live/README.md'
);
testSupport('Technical-Specification', 'e2e/pngjs.d.ts');
testSupport(
  'Testing-Specification',
  'unit/features/intelligence/a11y-test-helpers.ts unit/fixtures/material-symbols-codepoints.txt unit/fixtures/pages/README.md unit/fixtures/pages/login-only.html unit/fixtures/pages/otp-wait.html unit/fixtures/pages/signup-basic.html'
);
testSupport('Protocol-and-Test-Hygiene-Audits', 'unit/harness/isolation-probe.ts');
testSupport(
  'Audit-Version-and-Type-Coverage',
  'unit/harness/repo-scan-timeout.ts unit/helpers/project-root.ts'
);
testSupport(
  'Component-Harness-and-Interaction-Evidence',
  'unit/helpers/svelte-harness.ts unit/setup/web-locks.ts'
);
testSupport('UI-and-Storage-Contract-Assertions', 'unit/helpers/theme-contrast.ts');
testSupport(
  'Responsive-Layout-Preview-Toolchain',
  'visual/preview-about-panels.js visual/preview-nav-panels.js visual/preview-responsive-button-layout-entry.ts visual/preview-responsive-button-layout.html visual/preview-responsive-button-layout-shot-chromium.png visual/preview-responsive-button-layout-shot-webkit.png'
);

function rowFor(file: IndexedFile) {
  const path = file.path;
  let category: string;
  let owner: string | undefined;
  let disposition = 'SOURCE-REVIEW-OWNER-RECORDED';
  if (helperOwners.has(path)) {
    category = 'Application modules, styles, declarations and entrypoints';
    owner = helperOwners.get(path) as string;
  } else if (componentOwners.has(path)) {
    category = 'Svelte components';
    owner = componentOwners.get(path);
  } else if (testOwners.has(path)) {
    category = 'Test assertion files';
    owner = testOwners.get(path) as string;
  } else if (scriptOwners.has(path)) {
    category = path.includes('/baselines/') ? 'Audit baseline data' : 'Engineering scripts';
    owner = scriptOwners.get(path);
  } else if (support.has(path)) {
    category = 'Test support, fixtures, retained assets and guidance';
    owner = support.get(path);
  } else if (/^src\/locales\//.test(path)) {
    category = 'Locale data';
    owner = '03-architecture/Localization-and-Time.md';
    disposition = 'DECLARATIVE-DATA-CATALOGED; NOT-NATIVE-EXECUTION';
  } else if (/^src\/config\/.*\.json$/.test(path)) {
    category = 'Provider and detector data';
    owner = '03-architecture/Detection-and-Fetch-Algorithms.md';
    disposition = 'DECLARATIVE-DATA-CATALOGED';
  } else if (path === 'src/utils/dsl/README.md') {
    category = 'Historical supporting prose';
    owner = '03-architecture/Detection-and-Fetch-Algorithms.md';
    disposition = 'CONTEXT-ONLY; ACTIVE-CONTRACTS-TAKE-PRECEDENCE';
  } else if (path.startsWith('docs-site/')) {
    category = 'Public documentation site';
    owner = '04-engineering/Documentation-Site-Content-and-Visual-Contract.md';
    disposition = 'EXACT-INPUTS-RETAINED; PUBLISHED-PROSE-NOT-APP-AUTHORITY';
  } else if (path.startsWith('docs/')) {
    category = 'Historical supporting prose/configuration';
    owner = '04-engineering/Development-Standards.md';
    disposition = 'CONTEXT-ONLY; ACTIVE-CONTRACTS-TAKE-PRECEDENCE';
  } else if (path.startsWith('public/_locales/') || path.startsWith('store-listing/')) {
    category = 'Generated browser/store locale metadata';
    owner = '04-engineering/Locale-Artifact-and-Reference-Contracts.md';
    disposition = 'DERIVED-DATA-CONTRACT; NOT-STORE-PUBLICATION';
  } else if (path.startsWith('public/icons/') || path === 'public/welcome-icon.webp') {
    category = 'Public brand assets';
    owner = '02-interface/Design-System.md';
    disposition = 'EXACT-BYTES-RETAINED; NOT-NEW-RENDER';
  } else if (path === 'public/offscreen.html' || path === 'public/offscreen.js') {
    category = 'Offscreen audio assets';
    owner = '03-architecture/Notification-Delivery.md';
  } else if (path.startsWith('.github/workflows/')) {
    category = 'CI/release/deployment configuration';
    owner = '04-engineering/Deployment-Specification.md';
    disposition = 'SOURCE-CONFIGURED; REMOTE-EXECUTION-UNVERIFIED';
  } else if (path.startsWith('.github/')) {
    category = 'Repository support metadata';
    owner = '04-engineering/Development-Standards.md';
  } else if (path.startsWith('demo/')) {
    category = 'Local browser form fixtures';
    owner = '04-engineering/Supporting-Servers-Docs-and-Release-Tools.md';
    disposition = 'EXACT-FIXTURE-INPUT-RETAINED; NOT-LIVE-SIGNUP';
  } else if (path === 'package.json' || path === 'bun.lock') {
    category = 'Dependency manifest/lock';
    owner = '04-engineering/Dependency-Reconstruction.md';
    disposition = 'EXACT-PARSED-CONFIGURATION; INSTALL-UNVERIFIED';
  } else if (path === 'LICENSE') {
    category = 'Repository license';
    owner = '04-engineering/Reconstruction-Fixtures-and-Licensing.md';
    disposition = 'EXACT-NOTICE-RETAINED';
  } else if (['AGENTS.md', 'CONTRIBUTING.md', 'README.md'].includes(path)) {
    category = 'Repository guidance';
    owner = '04-engineering/Development-Standards.md';
    disposition = 'CONTEXT/POLICY; ACTIVE-CODE-DISTINGUISHED';
  } else if (path === 'playwright.live.config.ts') {
    category = 'Test/build configuration';
    owner = '04-engineering/Native-Browser-Glyph-and-Live-Test-Contracts.md';
  } else if (path === 'playwright.web-demo.config.ts') {
    category = 'Test/build configuration';
    owner = '04-engineering/Web-Demo-and-Browser-Identity-Assertions.md';
  } else if (/^playwright(?:\.mirror|\.webkit)?\.config\.ts$/.test(path)) {
    category = 'Test/build configuration';
    owner = '04-engineering/Browser-Preview-Transport-and-Assertions.md';
  } else if (
    [
      '.gitattributes',
      '.gitignore',
      'biome.json',
      'bun.test.config.ts',
      'bunfig.toml',
      'lefthook.yml',
      'tailwind.config.ts',
      'tsconfig.json',
      'tsconfig.ts-only.json',
      'wxt.config.ts',
    ].includes(path)
  ) {
    category = 'Test/build/configuration policy';
    owner = '04-engineering/Technical-Specification.md';
  } else throw new Error(`Unaccounted repository path: ${path}`);
  if (!owner) throw new Error(`No owner: ${path}`);
  readFileSync(resolve(root, owner));
  const currentHash = hash(readFileSync(resolve(repo, path)));
  if (currentHash !== file.sha256) throw new Error(`Source changed: ${path}`);
  return {
    source: path,
    sourceSha256: file.sha256,
    bytes: file.bytes,
    category,
    disposition,
    owner,
  };
}
const rows = inventory.files.map(rowFor);
for (const path of [...scriptOwners.keys(), ...support.keys()])
  if (!rows.some((row) => row.source === path))
    throw new Error(`Unindexed supplemental binding: ${path}`);
const counts: Record<string, number> = {};
for (const row of rows) counts[row.category] = (counts[row.category] ?? 0) + 1;
function output(path: string, content?: string) {
  const target = resolve(root, path);
  const rel = relative(root, target);
  if (isAbsolute(rel) || rel === '..' || /^\.\.[\\/]/.test(rel))
    throw new Error('Output outside docs-2');
  mkdirSync(dirname(target), { recursive: true });
  if (content !== undefined) writeFileSync(target, content);
  return target;
}
const fixturePaths = [
  'demo/signup-checkout.html',
  'demo/signup-newsletter.html',
  'demo/signup-social.html',
  'tests/unit/fixtures/pages/login-only.html',
  'tests/unit/fixtures/pages/otp-wait.html',
  'tests/unit/fixtures/pages/signup-basic.html',
];
const fixtures = fixturePaths.map((path) => ({
  source: path,
  sha256: hash(readFileSync(resolve(repo, path))),
  html: readFileSync(resolve(repo, path), 'utf8'),
}));
output(
  '04-engineering/reconstruction-fixtures/Forms.json',
  `${JSON.stringify({ qualification: 'Exact small local test inputs, not copied application modules or proof of production detection.', fixtures }, null, 2)}\n`
);
const retained: Array<{ source: string; destination: string; bytes: number; sha256: string }> = [];
for (const [source, name] of [
  ['tests/e2e/assets/roboto-latin-700-normal.woff2', 'roboto-latin-700-normal.woff2'],
  ['tests/unit/fixtures/material-symbols-codepoints.txt', 'material-symbols-codepoints.txt'],
  [
    'tests/visual/preview-responsive-button-layout-shot-chromium.png',
    'responsive-layout-chromium.png',
  ],
  ['tests/visual/preview-responsive-button-layout-shot-webkit.png', 'responsive-layout-webkit.png'],
  ['LICENSE', 'LICENSE-MIT.txt'],
]) {
  const destination = `04-engineering/reconstruction-fixtures/${name}`;
  const target = output(destination);
  copyFileSync(resolve(repo, source), target);
  const sourceBytes = readFileSync(resolve(repo, source));
  if (hash(readFileSync(target)) !== hash(sourceBytes)) throw new Error(`Copy mismatch: ${source}`);
  retained.push({ source, destination, bytes: sourceBytes.length, sha256: hash(sourceBytes) });
}
output(
  '04-engineering/reconstruction-fixtures/Provenance.json',
  `${JSON.stringify({ sourceInventorySha256: fingerprint, qualification: 'Original local public test inputs/notice retained byte-for-byte; no fresh capture, font decode, upstream verification or passing visual comparison.', retained }, null, 2)}\n`
);
output(
  '05-traceability/evidence/reconstruction-coverage.json',
  `${JSON.stringify({ sourceInventorySha256: fingerprint, qualification: 'Whole-inventory accounting by explicit semantic owners, data inputs or context-only disposition. Counts and ownership do not prove every private branch, native behavior or independent reconstruction equivalence. No app/test code imported or executed.', counts, rows }, null, 2)}\n`
);
const md = [
  '# Whole-repository reconstruction coverage',
  '',
  '[Machine-readable full-path ledger](evidence/reconstruction-coverage.json) accounts for every file in the reviewed snapshot. Source module/component/test owners are curated separately; script and supporting-input owners are explicit. Historical prose is context, not an extra implemented feature. No file disappears from the denominator because its filename is inconvenient.',
  '',
  `Snapshot SHA-256: ${fingerprint}. Files: ${rows.length}; unaccounted paths: 0. Current source hashes matched during generation; this is a sequential check, not a transactionally frozen repository.`,
  '',
  '| Category | Files |',
  '|---|---:|',
  ...Object.entries(counts)
    .sort()
    .map(([category, count]) => `| ${category} | ${count} |`),
  '',
  '## Full-path dispositions',
  '',
  '| Source evidence | Disposition | Authored owner |',
  '|---|---|---|',
];
for (const row of rows)
  md.push(
    `| \`${row.source}\` | ${row.disposition} | [${row.owner.replace(/.*\//, '')}](../${row.owner}) |`
  );
md.push(
  '',
  'See [Completeness Audit](Completeness-Audit.md) for the actual completion decision and remaining evidence limits. No reconstruction/native/test success is inferred from this ledger.',
  ''
);
output('05-traceability/Repository-Coverage.md', md.join('\n'));
console.log(
  JSON.stringify(
    {
      files: rows.length,
      counts,
      scriptBindings: scriptOwners.size,
      testSupportBindings: support.size,
      retainedAssets: retained.length,
      exactFormInputs: fixtures.length,
    },
    null,
    2
  )
);

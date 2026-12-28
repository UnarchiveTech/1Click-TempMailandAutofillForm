/** Package the CURRENT extension bundles as a static, isolated web demo. */
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { demoRedirects, siteSlug } from '../lib/site-path';

const root = resolve(import.meta.dir, '../../extension');
const demo = resolve(root, '../demo');
const slug = siteSlug();
const output = resolve(root, '.output/web-demo');
if (dirname(output) !== resolve(root, '.output'))
  throw new Error('Unexpected web demo output directory');
const source = join(root, '.output/web-demo-extension/chrome-mv3');
const build = Bun.spawn([process.execPath, 'run', 'build:chrome'], {
  cwd: root,
  env: { ...process.env, WEB_DEMO_BUILD: '1' },
  stdout: 'inherit',
  stderr: 'inherit',
});
if (await build.exited) throw new Error('The extension web target did not build');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { version: string };
const revision =
  process.env.GITHUB_SHA ||
  execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
await rm(output, { recursive: true, force: true });
const site = join(output, slug);
await mkdir(site, { recursive: true });
await cp(source, join(site, 'extension'), { recursive: true });
const bundle = async (entry: string, filename: string, format: 'esm' | 'iife') => {
  const result = await Bun.build({
    entrypoints: [join(demo, entry)],
    target: 'browser',
    format,
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  if (!result.success)
    throw new Error(`Could not bundle ${entry}: ${result.logs.map(String).join('\n')}`);
  await writeFile(join(site, filename), await result.outputs[0].text());
};
await bundle('bootstrap.ts', 'bootstrap.js', 'iife');
await bundle('shell.ts', 'shell.js', 'esm');
await bundle('sample.ts', 'sample.js', 'esm');
await bundle('confirm.ts', 'confirm.js', 'esm');
const bootstrap = '<script src="../bootstrap.js"></script>';
for (const name of ['popup', 'app', 'sidepanel']) {
  const file = join(site, 'extension', `${name}.html`);
  const html = await readFile(file, 'utf8');
  await writeFile(
    file,
    html.replace(
      '<body>',
      `<body>${bootstrap}<style>[data-web-demo] [data-demo-exit],[data-web-demo] #setting-installed-demo-mode{display:none}</style>`
    )
  );
}
await writeFile(
  join(site, 'extension/background.html'),
  `<!doctype html><html><head><meta charset="utf-8"></head><body>${bootstrap}<script src="background.js"></script></body></html>`
);
const copyKeys = {
  title: 'webDemo.title',
  fill: 'webDemo.fill',
  fillOtp: 'webDemo.fillOtp',
  signup: 'webDemo.signup',
  login: 'webDemo.login',
  newsletter: 'webDemo.newsletter',
  subscribed: 'webDemo.subscribed',
  signedIn: 'webDemo.signedIn',
  verify: 'webDemo.verify',
  verified: 'webDemo.verified',
  pending: 'webDemo.pending',
  failed: 'webDemo.failed',
  chromeStore: 'about.storeChrome',
  comingSoon: 'about.mirrorComingSoon',
  loading: 'common.loading',
  retry: 'common.retry',
  demo: 'about.demo',
  install: 'webDemo.install',
  extension: 'webDemo.extension',
  minimize: 'webDemo.minimize',
  expand: 'webDemo.expand',
  openInbox: 'mailActions.openInbox',
  logout: 'webDemo.logout',
  browseAutofill: 'webDemo.browseAutofill',
  sample: 'webDemo.sample',
  browse: 'webDemo.browse',
  browseUrl: 'webDemo.browseUrl',
  browseOpen: 'webDemo.browseOpen',
  browsePreview: 'webDemo.browsePreview',
  browseNewTab: 'webDemo.browseNewTab',
  browseInvalid: 'webDemo.browseInvalid',
  browseFallback: 'webDemo.browseFallback',
  browseHttp: 'webDemo.browseHttp',
  firstName: 'identities.firstNames',
  lastName: 'identities.lastNames',
  username: 'identities.username',
  email: 'savedLoginInfo.email',
  password: 'savedLoginInfo.password',
  otp: 'savedLoginInfo.otp',
};
const dictionaries: Record<string, Record<string, string>> = {};
for (const language of ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh']) {
  const dictionary = JSON.parse(await readFile(join(root, `src/locales/${language}.json`), 'utf8'));
  dictionaries[language] = Object.fromEntries(
    Object.entries(copyKeys).map(([name, key]) => {
      const value = key.split('.').reduce((node, part) => node?.[part], dictionary);
      if (typeof value !== 'string') throw new Error(`Missing ${language}:${key}`);
      return [name, value];
    })
  );
}
await writeFile(join(site, 'copy.json'), JSON.stringify(dictionaries));
await writeFile(join(site, 'version.json'), JSON.stringify({ version: pkg.version, revision }));
const head =
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="./extension/icons/icon32.png"><link rel="stylesheet" href="./demo.css">';
const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const chromeStoreUrl =
  'https://chromewebstore.google.com/detail/1click-temp-mail-with-aut/oilafkncmnboohnekbnokkifjbnjeecn';
await cp(join(demo, 'browser-icons'), join(site, 'browser-icons'), { recursive: true });
const browserDemoLinks = [
  ['Safari', 'safari'],
  ['Firefox', 'firefox'],
  ['Edge', 'microsoft-edge'],
]
  .map(
    ([browser, icon]) =>
      `<li><a class="browser-link" href="#try-demo" data-browser="${browser}"><img src="./browser-icons/${icon}.svg" width="22" height="22" alt=""><span data-copy="demo">Demo</span></a></li>`
  )
  .join('');
const header = `
  <header class="site-header">
    <div class="site-header-inner">
      <div class="brand-group">
        <a class="brand" href="https://unarchive.tech">
          <img src="./extension/icons/icon64.png" alt="" width="36" height="36">
          <h1 data-copy="title">${escapeAttribute(dictionaries.en.title)}</h1>
        </a>
        <bdi id="version">v${escapeAttribute(pkg.version)}</bdi>
      </div>
      <nav class="browser-nav" aria-labelledby="browser-links-label">
        <span id="browser-links-label" data-copy="install">${escapeAttribute(dictionaries.en.install)}</span>
        <ul>
          <li><a class="browser-link store-link" href="${chromeStoreUrl}" target="_blank" rel="noopener noreferrer" data-copy-label="chromeStore"><img src="./browser-icons/chrome.svg" width="22" height="22" alt=""></a></li>
          ${browserDemoLinks}
        </ul>
      </nav>
    </div>
  </header>`;
const views = `
  <div class="views" id="try-demo" tabindex="-1">
    <button type="button" data-view="sample" aria-pressed="true" aria-controls="sample-panel" data-copy="sample"></button>
    <button type="button" data-view="browse" aria-pressed="false" aria-controls="browse-panel" data-copy="browse"></button>
  </div>`;
const browsePanel = `
  <section id="browse-panel" class="browse-panel" hidden>
    <form id="browse-form" class="browse-form">
      <label for="browse-url" data-copy="browseUrl"></label>
      <div class="browse-controls">
        <input id="browse-url" type="text" inputmode="url" autocapitalize="none" spellcheck="false" dir="ltr" required aria-describedby="browse-hint">
        <button type="submit" data-copy="browseOpen"></button>
      </div>
      <div class="browse-help">
        <p id="browse-hint" role="status" data-copy="browseFallback"></p>
        <a id="browse-open" target="_blank" rel="noopener noreferrer" data-copy="browseNewTab" hidden></a>
        <p id="browse-autofill" data-copy="browseAutofill"></p>
      </div>
    </form>
    <iframe id="browse-preview" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" hidden></iframe>
  </section>`;
await writeFile(
  join(site, 'index.html'),
  `<!doctype html><html lang="en"><head>${head}<title>${escapeAttribute(dictionaries.en.title)}</title></head><body class="demo-page">${header}<div class="page-wrap"><div class="startup-status"><p id="status" role="status" data-failure="${escapeAttribute(dictionaries.en.failed)}">${escapeAttribute(dictionaries.en.loading)}</p><button id="retry" type="button" data-copy="retry" hidden>${escapeAttribute(dictionaries.en.retry)}</button></div>${views}<main id="workspace"><section id="sample-panel" class="sample-panel"><iframe id="sample" title="AltBox"></iframe></section>${browsePanel}</main></div><section id="extensionViewport" class="extension-panel" aria-labelledby="extension-heading"><div class="panel-heading"><img src="./extension/icons/icon32.png" width="24" height="24" alt=""><span id="extension-heading" data-copy="extension"></span><span id="inbox-notice" data-copy="pending" hidden></span><button id="open-inbox" type="button" data-copy="openInbox" hidden></button><button id="extension-toggle" type="button" aria-expanded="false" aria-controls="extension"><span aria-hidden="true">+</span></button></div><iframe id="extension" title="AltBox" hidden></iframe></section><iframe id="background" title="" hidden></iframe><script type="module" src="./shell.js"></script></body></html>`
);
const input = (name: string, type: string, autocomplete: string) =>
  `<label><span data-copy="${name}"></span><input name="${name}" id="${name}" type="${type}" autocomplete="${autocomplete}" required></label>`;
for (const mode of ['signup', 'login', 'newsletter'] as const) {
  const signupFields =
    mode === 'signup'
      ? input('firstName', 'text', 'given-name') +
        input('lastName', 'text', 'family-name') +
        input('username', 'text', 'username')
      : '';
  const password = mode === 'signup' ? input('password', 'password', 'new-password') : '';
  await writeFile(
    join(site, mode === 'signup' ? 'sample.html' : `${mode}.html`),
    `<!doctype html><html lang="en"><head>${head}<title>Demo Shop</title></head><body class="sample"><h1>Demo Shop</h1><nav><a href="./sample.html" data-copy="signup"></a> · <a href="./newsletter.html" data-copy="newsletter"></a> · <a href="./login.html" data-copy="login"></a></nav><h2 data-copy="${mode}"></h2><form id="signup" data-mode="${mode}">${signupFields}${input('email', 'email', 'email')}${password}<div class="form-actions"><button type="button" id="sample-fill" data-copy="fill"></button><button type="submit" data-copy="${mode}"></button></div></form><form id="verification" hidden><label><span data-copy="otp"></span><input name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><div class="form-actions"><button type="button" id="sample-fill-otp" data-copy="fillOtp"></button><button type="submit" data-copy="verify"></button></div></form><p id="result" role="status"></p><a id="login-link" data-copy="login" href="./login.html" hidden></a><button id="logout" type="button" data-copy="logout" hidden></button><script src="./bootstrap.js"></script><script type="module" src="./sample.js"></script><script src="./extension/content-runtime.js" defer></script></body></html>`
  );
}
await cp(join(demo, 'demo.css'), join(site, 'demo.css'));
await writeFile(
  join(site, 'confirm.html'),
  `<!doctype html><html lang="en"><head>${head}<title>Demo Shop</title></head><body class="sample"><button type="button" disabled></button><p role="status"></p><script type="module" src="./confirm.js"></script></body></html>`
);
await writeFile(
  join(output, 'index.html'),
  `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=./${slug}/"><title>AltBox</title></head><body><a href="./${slug}/">AltBox</a></body></html>`
);
const contentSecurityPolicy = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`;
const browsePolicy = contentSecurityPolicy.replace("frame-src 'self'", "frame-src 'self' https:");
const browseHeaders = [`/${slug}/`, `/${slug}/index.html`]
  .map(
    (path) => `${path}\n  ! Content-Security-Policy\n  Content-Security-Policy: ${browsePolicy}\n`
  )
  .join('');
await writeFile(
  join(output, '_headers'),
  `/*\n  Content-Security-Policy: ${contentSecurityPolicy}\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n/${slug}/*\n  Cache-Control: no-cache\n${browseHeaders}`
);
await writeFile(join(output, '_redirects'), demoRedirects(slug));
const worker = await Bun.build({
  entrypoints: [join(demo, 'server/worker.ts')],
  target: 'browser',
  format: 'esm',
  define: { __DEMO_SITE_PATH__: JSON.stringify(`/${slug}/`) },
});
if (!worker.success) throw new Error('Could not bundle the demo mail worker');
await writeFile(join(output, '_worker.js'), await worker.outputs[0].text());
await writeFile(
  join(output, '_routes.json'),
  JSON.stringify({
    version: 1,
    include: ['/api/demo-mail/*'],
    exclude: [],
  })
);
console.log(`Built web demo from ${revision.slice(0, 7)} in ${output}`);

/** Preview the built site and its mail worker on loopback. */
import { Database } from 'bun:sqlite';
import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLocalMail } from '../../demo/server/local-mail';

const root = await realpath(resolve('.output/web-demo'));
const headers = await readFile(resolve(root, '_headers'), 'utf8');
const policies = new Map<string, string>();
let headerPath = '';
for (const line of headers.split(/\r?\n/)) {
  if (line.startsWith('/')) headerPath = line;
  const policy = line.match(/^\s+Content-Security-Policy: (.+)$/)?.[1];
  if (policy) policies.set(headerPath, policy);
}
const csp = policies.get('/*');
if (!csp) throw new Error('Missing generated demo CSP');
const workerModule = (await import(
  pathToFileURL(resolve(root, '_worker.js')).href
)) as typeof import('../../demo/server/worker');
const offline = process.env.DEMO_OFFLINE === '1';
const localMail = createLocalMail();
if (offline) setInterval(localMail.sweepExpired, 60_000).unref();
const worker = offline
  ? workerModule.createDemoWorker(localMail.inbox, localMail.send)
  : workerModule.default;
const db = new Database();
db.exec(await readFile('../demo/server/schema.sql', 'utf8'));
const env = {
  ASSETS: {
    async fetch(request: Request) {
      try {
        const pathname = decodeURIComponent(new URL(request.url).pathname);
        const file = await realpath(
          resolve(root, `.${pathname}${pathname.endsWith('/') ? 'index.html' : ''}`)
        );
        const delta = relative(root, file);
        if (isAbsolute(delta) || delta === '..' || delta.startsWith(`..${sep}`)) {
          return new Response(null, { status: 404 });
        }
        return new Response(Bun.file(file), {
          headers: {
            'Content-Security-Policy': policies.get(pathname) ?? csp,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-store',
          },
        });
      } catch {
        return new Response(null, { status: 404 });
      }
    },
  },
  BREVO_API_KEY: offline ? 'local-only' : process.env.BREVO_API_KEY,
  DEMO_VERIFICATION_SECRET: `${crypto.randomUUID()}${crypto.randomUUID()}`,
  DEMO_DB: {
    prepare(sql: string) {
      function bind(...values: (string | number)[]) {
        return {
          bind,
          first: async <T>() => db.query<T, (string | number)[]>(sql).get(...values),
          run: async () => ({ meta: { changes: db.query(sql).run(...values).changes } }),
        };
      }
      return bind();
    },
  },
};
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.DEMO_PORT ?? 3100),
  idleTimeout: 30,
  fetch(request) {
    const url = new URL(request.url);
    if (!['127.0.0.1', 'localhost', 'demo.localhost'].includes(url.hostname)) {
      return new Response(null, { status: 403 });
    }
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('CF-Connecting-IP', '127.0.0.1');
    return worker.fetch(new Request(request, { headers: requestHeaders }), {
      ...env,
      DEMO_ORIGIN: url.origin,
    });
  },
});
console.log(
  `Web demo listening at ${server.url} (${offline ? 'offline local mail' : 'live mail'})`
);

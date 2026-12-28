/**
 * Stands in for the internet in the native Chrome suite. Playwright cannot
 * intercept the background worker's requests, so Chrome resolves every outside
 * host to this local HTTPS server, which answers with fixed data. Page routes
 * still take precedence. E2E_LIVE_NETWORK=1 turns it off.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** A throwaway certificate, made on each run so no private key is committed. */
function certificate(): { key: Buffer; cert: Buffer } {
  const directory = mkdtempSync(path.join(tmpdir(), 'e2e-cert-'));
  const key = path.join(directory, 'key.pem');
  const cert = path.join(directory, 'cert.pem');
  try {
    const request = 'req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=e2e'.split(' ');
    execFileSync('openssl', [...request, '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function offlineReply(host: string, url: URL): { status: number; body: unknown } {
  if (host === 'api.ipify.org') return { status: 200, body: { ip: '127.0.0.1' } };
  if (url.pathname === '/resolve' || url.pathname === '/dns-query') {
    return { status: 200, body: { Status: 0, Answer: [] } };
  }
  if (host === 'api.guerrillamail.com' && url.pathname === '/ajax.php') {
    const action = url.searchParams.get('f');
    if (action === 'check_email' || action === 'get_email_list') {
      return { status: 200, body: { list: [], count: '0' } };
    }
    const user = url.searchParams.get('email_user') ?? 'e2e';
    return {
      status: 200,
      body: {
        email_addr: `${user}@guerrillamailblock.com`,
        email_timestamp: Math.floor(Date.now() / 1000),
        sid_token: 'e2e',
      },
    };
  }
  if (url.pathname === '/api/v2/inbox') return { status: 200, body: {} };
  // Favicons, avatars and everything else: absent, so fallbacks render.
  return { status: 404, body: {} };
}

function answer(request: IncomingMessage, response: ServerResponse): void {
  const host = request.headers.host?.split(':')[0] ?? '';
  const { status, body } = offlineReply(host, new URL(request.url ?? '/', `https://${host}`));
  response.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
  });
  response.end(JSON.stringify(body));
}

export async function startOfflineServer(): Promise<{
  chromiumArgs: string[];
  close: () => Promise<void>;
}> {
  const server = createServer(certificate(), answer);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    chromiumArgs: [
      `--host-resolver-rules=MAP * 127.0.0.1:${port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
      '--ignore-certificate-errors',
    ],
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

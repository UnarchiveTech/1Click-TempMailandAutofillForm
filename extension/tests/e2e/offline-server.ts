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
  // One reply serves the list, message and raw-source GraphQL queries.
  if (host === 'api.maildrop.cc') {
    const summary = {
      id: 'e2e-mail',
      headerfrom: 'Example Shop <no-reply@shop.example>',
      subject: 'Your verification code',
      date: new Date().toISOString(),
    };
    const data = [
      `From: ${summary.headerfrom}`,
      `Subject: ${summary.subject}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Your verification code is 482913.',
    ].join('\r\n');
    return {
      status: 200,
      body: { data: { inbox: [summary], message: { ...summary, html: '', data } } },
    };
  }
  if (host === 'api.catchmail.io') {
    const summary = {
      id: 'e2e-mail',
      from: 'Example Shop <no-reply@shop.example>',
      subject: 'Your verification code',
      date: new Date().toISOString(),
    };
    return {
      status: 200,
      body: url.pathname.startsWith('/api/v1/message/')
        ? { ...summary, body: { text: 'Your verification code is 482913.', html: '' } }
        : { messages: [summary] },
    };
  }
  if (host === 'api.duckmail.sbs') {
    if (url.pathname === '/domains') {
      return { status: 200, body: { 'hydra:member': [{ domain: 'duck.example' }] } };
    }
    if (url.pathname === '/accounts') {
      return { status: 200, body: { id: 'e2e-account', address: 'e2e.name@duck.example' } };
    }
    if (url.pathname === '/token') {
      return { status: 200, body: { id: 'e2e-account', token: 'e2e-token' } };
    }
    const summary = {
      id: 'e2e-mail',
      from: { name: 'Example Shop', address: 'no-reply@shop.example' },
      subject: 'Your verification code',
      createdAt: new Date().toISOString(),
    };
    if (url.pathname === '/messages') {
      return { status: 200, body: { 'hydra:member': [summary] } };
    }
    if (url.pathname.startsWith('/sources/')) return { status: 404, body: {} };
    return {
      status: 200,
      body: { ...summary, text: 'Your verification code is 482913.', html: [] },
    };
  }
  if (host === 'api.best-tempmail.com') {
    const message = {
      id: 'e2e-mail',
      from: 'Example Shop <no-reply@shop.example>',
      subject: 'Your verification code',
      date: new Date().toISOString(),
      text: 'Your verification code is 482913.',
      html: '',
    };
    if (url.pathname === '/v1/inboxes') {
      return { status: 200, body: { success: true, address: 'e2e@best.example' } };
    }
    return {
      status: 200,
      body: url.pathname.endsWith('/messages') ? { messages: [message] } : { message },
    };
  }
  if (host === 'mailsac.com' && url.pathname.startsWith('/api/')) {
    const summary = {
      _id: 'e2e-mail',
      from: [{ name: 'Example Shop', address: 'no-reply@shop.example' }],
      subject: 'Your verification code',
      received: new Date().toISOString(),
    };
    if (url.pathname.startsWith('/api/raw/')) {
      const raw = [
        'From: Example Shop <no-reply@shop.example>',
        'Subject: Your verification code',
        'Content-Type: text/plain; charset=utf-8',
        '',
        'Your verification code is 482913.',
      ].join('\r\n');
      return { status: 200, body: raw };
    }
    return { status: 200, body: url.pathname.endsWith('/messages') ? [summary] : summary };
  }
  // Favicons, avatars and everything else: absent, so fallbacks render.
  return { status: 404, body: {} };
}

function answer(request: IncomingMessage, response: ServerResponse): void {
  const host = request.headers.host?.split(':')[0] ?? '';
  const reply = offlineReply(host, new URL(request.url ?? '/', `https://${host}`));
  const status = request.method === 'OPTIONS' ? 204 : reply.status;
  const { body } = reply;
  response.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    // A JSON POST or a bearer token is preflighted first.
    'access-control-allow-headers': 'content-type, authorization, mailsac-key',
  });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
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

import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { createInboxClient } from '../../../../demo/server/inbox.js';
import { createDemoWorker } from '../../../../demo/server/worker.js';

test('the hosted signup and login deliver to the allocated inbox and consume codes once', async () => {
  using db = new Database();
  db.exec(await Bun.file('../demo/server/schema.sql').text());
  let deliveredTo = '';
  let deliveredCode = '';
  let deliveredLink: URL | undefined;
  const inbox = {
    create: async () => ({
      address: 'temporary@example.test',
      token: 'provider-session',
      provider: 'test-provider',
      instanceId: undefined,
    }),
    read: async (token: string) => {
      expect(token).toBe('provider-session');
      return deliveredCode
        ? [
            {
              id: '1',
              from: 'bounces-123-456@gw.d.sender-sib.com',
              from_name: '',
              subject: `Your demo verification code: ${deliveredCode}`,
              body_html: '',
              body_plain: '',
              received_at: Date.now(),
            },
            {
              id: '2',
              from: 'bounces-123-456@gw.d.sender-sib.com.example.test',
              from_name: '',
              subject: `Your demo verification code: ${deliveredCode}`,
              body_html: '',
              body_plain: '',
              received_at: Date.now(),
            },
            {
              id: '3',
              from: 'auth@demo.unarchive.tech',
              from_name: '',
              subject: `Your demo verification code: ${deliveredCode === '000000' ? '000001' : '000000'}`,
              body_html: '',
              body_plain: '',
              received_at: Date.now(),
            },
          ]
        : [];
    },
  };
  const worker = createDemoWorker(inbox, async (_config, recipient, code, _send, link) => {
    deliveredTo = recipient;
    deliveredCode = code;
    deliveredLink = link;
  });
  const origin = 'https://demo.unarchive.tech';
  const env = {
    ASSETS: { fetch: async () => new Response('static') },
    BREVO_API_KEY: 'test-only',
    DEMO_VERIFICATION_SECRET: 'test-only-secret-at-least-32-bytes',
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
  let session = '';
  const call = (action: string, body?: string, site = origin) =>
    worker.fetch(
      new Request(`${origin}/api/demo-mail/${action}`, {
        method: 'POST',
        body,
        headers: {
          origin: site,
          'CF-Connecting-IP': '192.0.2.1',
          authorization: `Bearer ${session}`,
        },
      }),
      env
    );
  expect((await call('create', undefined, 'https://other.example')).status).toBe(403);
  const created = await call('create');
  expect(created.status).toBe(201);
  const publicInbox = (await created.json()) as {
    address: string;
    session: string;
    token?: string;
  };
  session = publicInbox.session;
  expect(publicInbox.token).toBeUndefined();
  expect((await call('login')).status).toBe(409);
  expect((await call('signup', 'someone-else@example.test')).status).toBe(202);
  expect(deliveredTo).toBe(publicInbox.address);
  expect((await call('signup')).status).toBe(429);
  const polled = (await (await call('poll')).json()) as {
    messages: Array<{ body_plain: string; magicLinks?: Array<{ url: string }> }>;
  };
  expect(polled.messages[0]).toMatchObject({
    body_plain: '',
    magicLinks: [{ url: deliveredLink?.href }],
  });
  expect(polled.messages[1].magicLinks).toBeUndefined();
  expect(polled.messages[2].magicLinks).toBeUndefined();
  expect((await call('poll')).status).toBe(429);
  const badCode = deliveredCode === '000000' ? '000001' : '000000';
  expect((await call('verify', badCode)).status).toBe(400);
  const results = await Promise.all([call('verify', deliveredCode), call('verify', deliveredCode)]);
  expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
  expect((await call('magic', deliveredLink?.hash.slice(1))).status).toBe(400);
  expect((await call('login')).status).toBe(202);
  expect(deliveredLink?.pathname).toBe('/temp-mail/confirm.html');
  expect((await call('magic', deliveredLink?.hash.slice(1))).status).toBe(200);
  expect((await call('verify', deliveredCode)).status).toBe(400);
  expect((await call('magic', deliveredLink?.hash.slice(1))).status).toBe(400);
  db.exec('UPDATE demo_session SET sent = 0');
  expect((await call('login')).status).toBe(202);
  for (let i = 0; i < 5; i++) {
    expect((await call('verify', deliveredCode === '000000' ? '000001' : '000000')).status).toBe(
      400
    );
  }
  expect((await call('verify', deliveredCode)).status).toBe(400);
});

test('newsletter verification is single use and does not register a login', async () => {
  using db = new Database();
  db.exec(await Bun.file('../demo/server/schema.sql').text());
  let deliveredCode = '';
  const worker = createDemoWorker(
    {
      create: async () => ({
        address: 'news@example.test',
        token: 'token',
        provider: 'test',
        instanceId: undefined,
      }),
      read: async () => [],
    },
    async (_config, _recipient, code) => {
      deliveredCode = code;
    }
  );
  const origin = 'https://demo.unarchive.tech';
  const env = {
    ASSETS: { fetch: async () => new Response() },
    BREVO_API_KEY: 'test',
    DEMO_VERIFICATION_SECRET: 'a-secret-at-least-thirty-two-characters',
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
  let session = '';
  const call = (action: string, body?: string) =>
    worker.fetch(
      new Request(`${origin}/api/demo-mail/${action}`, {
        method: 'POST',
        body,
        headers: { origin, 'CF-Connecting-IP': '192.0.2.1', authorization: `Bearer ${session}` },
      }),
      env
    );
  session = (await (await call('create')).json()).session;
  expect((await call('newsletter')).status).toBe(202);
  expect((await call('verify', deliveredCode)).status).toBe(200);
  expect((await call('verify', deliveredCode)).status).toBe(400);
  expect((await call('login')).status).toBe(409);
  expect((await (await call('poll')).json()).confirmed).toBe('newsletter');
});

test('the provider adapter creates a session and reads mail with the same cookie', async () => {
  const urls: string[] = [];
  const send = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const operation = url.searchParams.get('f') ?? '';
    urls.push(operation);
    if (operation === 'get_email_address') {
      return Response.json({ email_addr: 'temp@example.test', sid_token: 'test-session' });
    }
    expect(new Headers(init?.headers).get('cookie')).toBe('PHPSESSID=test-session');
    if (operation === 'check_email') return Response.json({ list: [{ mail_id: '1' }] });
    expect(url.searchParams.get('email_id')).toBe('1');
    if (operation === 'fetch_email') {
      return Response.json({
        mail_subject: 'Your demo verification code',
        mail_body: '<pre></pre>',
      });
    }
    return Response.json({
      source:
        'Subject: Your demo verification code\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n<p>Your verification code is <strong>654321</strong>.</p>',
    });
  };
  const provider = createInboxClient(send);
  const inbox = await provider.create();
  const [mail] = await provider.read(inbox.token);
  expect(extractOTP(mail.subject, mail.body_html)).toBe('654321');
  expect(urls).toEqual(['get_email_address', 'check_email', 'fetch_email', 'get_email_source']);
});

test('the delivered subject alone supplies the OTP when the provider omits the message body', () => {
  expect(extractOTP('Your demo verification code: 654321', '<pre></pre>')).toBe('654321');
});

test('an unavailable configured instance falls through and polling stays on the allocated instance', async () => {
  const queried: string[] = [];
  let empty = true;
  const client = createInboxClient(async (url, init) => {
    queried.push(url.hostname);
    if (url.hostname === 'alphac.qd.je') return new Response(null, { status: 503 });
    expect(url.hostname).toBe('raceco.dpdns.org');
    if (url.pathname.endsWith('/inbox')) {
      return Response.json({
        success: true,
        result: { email: { id: 23, address: 'mail@example.test' }, token: 'instance-secret' },
      });
    }
    expect(url.pathname).toBe('/api/v2/inbox/23/messages');
    expect(new Headers(init?.headers).get('X-Burner-Key')).toBe('instance-secret');
    if (empty) return Response.json({ success: true, errors: null, result: null });
    return Response.json([
      {
        id: 'message-uuid',
        from_address: 'hello@example.test',
        subject: 'Real inbox mail',
        body_plain: 'Hello',
        received_at: '2026-11-18T10:00:00Z',
      },
    ]);
  });
  const inbox = await client.create('burner');
  expect(inbox.instanceId).toBe('raceco');
  expect(await client.read(inbox.token)).toEqual([]);
  empty = false;
  const messages = await client.read(inbox.token, 99);
  expect(messages).toMatchObject([
    {
      id: 'message-uuid',
      subject: 'Real inbox mail',
      received_at: Date.parse('2026-11-18T10:00:00Z'),
    },
  ]);
  expect(queried).toEqual([
    'alphac.qd.je',
    'raceco.dpdns.org',
    'raceco.dpdns.org',
    'raceco.dpdns.org',
  ]);
  await expect(client.create('burner', 'alphac')).rejects.toThrow('inbox-provider-unavailable');
  expect(queried[queried.length - 1]).toBe('alphac.qd.je');
  await expect(client.create('burner', 'https://unknown.example')).rejects.toThrow(
    'inbox-provider-unavailable'
  );
  expect(queried).toHaveLength(5);
});

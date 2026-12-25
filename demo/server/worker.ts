import {
  DEMO_SENDER,
  isDemoVerificationSender,
  sendVerificationEmail,
  VERIFICATION_SUBJECT_PREFIX,
} from './brevo.js';
import { createInboxClient } from './inbox.js';
import {
  generateVerificationCode,
  matchesVerificationCode,
  signVerificationCode,
} from './verification-code.js';

interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
}

interface Environment {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DEMO_DB?: { prepare(sql: string): Statement };
  BREVO_API_KEY?: string;
  DEMO_VERIFICATION_SECRET?: string;
  DEMO_ORIGIN?: string;
}

interface Session {
  address: string;
  token: string;
  registered: number;
  challenge: string | null;
  digest: string | null;
  code_expires: number;
  mode: string | null;
  confirmed: number;
  sent: number;
}

declare const __DEMO_SITE_PATH__: string;
const sitePath = typeof __DEMO_SITE_PATH__ === 'string' ? __DEMO_SITE_PATH__ : '/temp-mail/';
const apiRoot = '/api/demo-mail';
const minute = 60_000;
const day = 1440 * minute;
const reply = (status: number, body: object = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const confirmationUrl = (origin: string, challenge: string) =>
  new URL(`${sitePath}confirm.html#${challenge}`, origin);

async function deliveredMessages(
  messages: Awaited<ReturnType<ReturnType<typeof createInboxClient>['read']>>,
  session: Session,
  secret: string,
  origin: string
) {
  const { challenge, digest, code_expires: expiresAt } = session;
  if (!challenge || !digest || expiresAt <= Date.now()) return messages;
  const signature = Uint8Array.fromBase64(digest);
  const url = confirmationUrl(origin, challenge);
  return Promise.all(
    messages.map(async (message) => {
      if (
        !isDemoVerificationSender(message.from) ||
        !message.subject.startsWith(VERIFICATION_SUBJECT_PREFIX)
      )
        return message;
      const code = message.subject.slice(VERIFICATION_SUBJECT_PREFIX.length);
      if (!(await matchesVerificationCode(secret, challenge, code, signature))) return message;
      // Some providers retain the exact subject and sender while omitting the body.
      // Expose the same link that Brevo received only after observing delivery.
      return {
        ...message,
        magicLinks: [{ url: url.href, host: url.host, score: 100, expiresAt }],
        hasMagicLink: true,
      };
    })
  );
}

/**
 * The address a per-visitor quota is keyed on. One IPv6 subscriber holds a whole
 * /64, so keying on the full address would let it rotate past every limit.
 */
export function quotaAddress(ip: string): string {
  // IPv4, including the IPv4-mapped spelling.
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(':') : [];
    groups.push(...Array(Math.max(0, 8 - groups.length - rest.length)).fill('0'), ...rest);
  }
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group || '0', 16).toString(16))
    .join(':')}::/64`;
}

async function readCredential(request: Request, size: number) {
  const length = request.headers.get('content-length');
  if (length !== null && length !== String(size)) return '';
  const reader = request.body?.getReader();
  if (!reader) return '';
  let credential = '';
  for (;;) {
    const part = await reader.read();
    if (part.done) return credential;
    if (part.value.length > size - credential.length) {
      await reader.cancel();
      return '';
    }
    credential += String.fromCharCode(...part.value);
  }
}

export function createDemoWorker(inbox = createInboxClient(), send = sendVerificationEmail) {
  return {
    async fetch(request: Request, env: Environment): Promise<Response> {
      const url = new URL(request.url);
      if (!url.pathname.startsWith(`${apiRoot}/`)) return env.ASSETS.fetch(request);
      const origin = env.DEMO_ORIGIN ?? 'https://demo.unarchive.tech';
      const db = env.DEMO_DB;
      const secret = env.DEMO_VERIFICATION_SECRET;
      const apiKey = env.BREVO_API_KEY;
      if (url.origin !== origin || request.headers.get('origin') !== origin) return reply(403);
      if (!db || !secret || secret.length < 32) return reply(503);
      if (request.method !== 'POST') return reply(405);

      const now = Date.now();
      const action = url.pathname.slice(apiRoot.length + 1);
      const id = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9-]{36})$/)?.[1];
      const run = (sql: string, ...args: (string | number)[]) =>
        db
          .prepare(sql)
          .bind(...args)
          .run();
      const readSession = (sessionId: string) =>
        db
          .prepare('SELECT * FROM demo_session WHERE id = ? AND expires > ?')
          .bind(sessionId, Date.now())
          .first<Session>();
      async function reserve(kind: string, limit: number) {
        const ip = request.headers.get('CF-Connecting-IP');
        if (!ip) return false;
        const visitor = new Uint8Array(
          await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(JSON.stringify([secret, quotaAddress(ip)]))
          )
        ).toBase64();
        const result = await run(
          'INSERT INTO demo_quota SELECT ?, ?, ?, ? WHERE ' +
            '(SELECT count(*) FROM demo_quota WHERE kind = ? AND created > ?) < 100 AND ' +
            '(SELECT count(*) FROM demo_quota WHERE kind = ? AND created > ? AND visitor = ?) < ?',
          crypto.randomUUID(),
          kind,
          visitor,
          now,
          kind,
          now - day,
          kind,
          now - day,
          visitor,
          limit
        );
        return result.meta.changes === 1;
      }

      try {
        if (action === 'magic') {
          const challenge = await readCredential(request, 36);
          if (!/^[a-f0-9-]{36}$/.test(challenge)) return reply(400);
          const result = await run(
            "UPDATE demo_session SET digest = NULL, registered = CASE WHEN mode = 'newsletter' THEN registered ELSE 1 END, confirmed = 1, " +
              "sent = CASE WHEN mode = 'signup' THEN 0 ELSE sent END " +
              'WHERE challenge = ? AND digest IS NOT NULL AND attempts > 0 AND code_expires > ? AND expires > ?',
            challenge,
            Date.now(),
            Date.now()
          );
          return reply(result.meta.changes === 1 ? 200 : 400);
        }
        if (action === 'create') {
          const providerId = url.searchParams.get('provider') ?? undefined;
          const requestedInstance = url.searchParams.get('instance');
          const instanceId =
            requestedInstance === 'random' ? undefined : (requestedInstance ?? undefined);
          await run('DELETE FROM demo_session WHERE expires <= ?', now);
          await run('DELETE FROM demo_quota WHERE created <= ?', now - day);
          if (!(await reserve('create', 5))) return reply(429);
          const {
            address,
            token,
            provider,
            instanceId: allocatedInstance,
          } = await inbox.create(providerId, instanceId);
          const session = crypto.randomUUID();
          const expires = now + 30 * minute;
          await run(
            'INSERT INTO demo_session(id, address, token, expires) VALUES (?, ?, ?, ?)',
            session,
            address,
            token,
            expires
          );
          return reply(201, { session, address, expires, provider, instanceId: allocatedInstance });
        }
        if (!id) return reply(401);
        const session = await readSession(id);
        if (!session) return reply(401);

        if (action === 'poll') {
          const cursor = url.searchParams.get('since') ?? '0';
          if (!/^\d{1,15}$/.test(cursor)) return reply(400);
          const claimed = await run(
            'UPDATE demo_session SET polled = ? WHERE id = ? AND polled <= ?',
            now,
            id,
            now - 10_000
          );
          if (!claimed.meta.changes) return reply(429);
          const messages = await inbox.read(session.token, Number(cursor));
          const active = await readSession(id);
          if (!active) return reply(401);
          // A poll can overlap delivery. Do not advance past mail received
          // before the matching challenge has finished saving.
          if (
            active.challenge &&
            !active.digest &&
            !active.confirmed &&
            active.sent > Date.now() - minute
          ) {
            return reply(200, { messages: [], confirmed: null });
          }
          return reply(200, {
            messages: await deliveredMessages(messages, active, secret, origin),
            confirmed: active.confirmed ? active.mode : null,
          });
        }
        if (action === 'signup' || action === 'login' || action === 'newsletter') {
          if (!apiKey) return reply(503);
          const registered = action === 'login' ? 1 : action === 'signup' ? 0 : session.registered;
          if (session.registered !== registered) return reply(409);
          const challenge = crypto.randomUUID();
          const code = generateVerificationCode();
          const digest = (await signVerificationCode(secret, challenge, code)).toBase64();
          // A pending send disables verification. Reserve before contacting Brevo.
          const claim = await run(
            'UPDATE demo_session SET challenge = ?, digest = NULL, sent = ?, attempts = 0, mode = ?, confirmed = 0 ' +
              'WHERE id = ? AND registered = ? AND sent <= ?',
            challenge,
            now,
            action,
            id,
            registered,
            now - minute
          );
          if (!claim.meta.changes) return reply(429);
          try {
            if (!(await reserve('send', 6))) {
              await run(
                'UPDATE demo_session SET challenge = NULL WHERE id = ? AND challenge = ?',
                id,
                challenge
              );
              return reply(429);
            }
            await send(
              { apiKey, senderEmail: DEMO_SENDER, senderName: 'Unarchive' },
              session.address,
              code,
              fetch,
              confirmationUrl(origin, challenge)
            );
          } catch (error) {
            await run(
              'UPDATE demo_session SET challenge = NULL WHERE id = ? AND challenge = ?',
              id,
              challenge
            );
            throw error;
          }
          await run(
            'UPDATE demo_session SET digest = ?, code_expires = ?, attempts = 5 WHERE id = ? AND challenge = ?',
            digest,
            Date.now() + 10 * minute,
            id,
            challenge
          );
          return reply(202);
        }
        if (action === 'verify') {
          const code = await readCredential(request, 6);
          if (
            !/^\d{6}$/.test(code) ||
            !session.challenge ||
            !session.digest ||
            session.code_expires <= now
          )
            return reply(400);
          const matches = await matchesVerificationCode(
            secret,
            session.challenge,
            code,
            Uint8Array.fromBase64(session.digest)
          );
          const update = await run(
            'UPDATE demo_session SET attempts = attempts - 1, digest = CASE WHEN ? THEN NULL ELSE digest END, ' +
              "sent = CASE WHEN ? AND mode = 'signup' THEN 0 ELSE sent END, " +
              "registered = CASE WHEN ? AND mode != 'newsletter' THEN 1 ELSE registered END, confirmed = CASE WHEN ? THEN 1 ELSE confirmed END " +
              'WHERE id = ? AND challenge = ? AND digest IS NOT NULL AND attempts > 0 AND code_expires > ? AND expires > ?',
            Number(matches),
            Number(matches),
            Number(matches),
            Number(matches),
            id,
            session.challenge,
            Date.now(),
            Date.now()
          );
          return reply(matches && update.meta.changes ? 200 : 400, { mode: session.mode });
        }
        return reply(404);
      } catch {
        return reply(502);
      }
    },
  };
}

export default createDemoWorker();

import { expect, test } from 'bun:test';
import { createInboxClient, MAX_RESPONSE_BYTES } from '../../../../demo/server/inbox.js';
import { quotaAddress } from '../../../../demo/server/worker.js';

test('the visitor quota is keyed on the IPv6 /64 and the whole IPv4 address', () => {
  expect(quotaAddress('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
  expect(quotaAddress('2001:0DB8:0001:0002::1')).toBe('2001:db8:1:2::/64');
  expect(quotaAddress('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(quotaAddress('192.0.2.1')).toBe('192.0.2.1');
  expect(quotaAddress('::ffff:192.0.2.1')).toBe('::ffff:192.0.2.1');
});

/** A Guerrilla-shaped provider with three messages and a configurable detail call. */
function client(detail: (id: string) => Response) {
  return createInboxClient(async (input) => {
    const url = new URL(String(input));
    if (url.searchParams.get('f') === 'check_email') {
      return Response.json({ list: [{ mail_id: '1' }, { mail_id: '2' }, { mail_id: '3' }] });
    }
    return detail(url.searchParams.get('email_id') ?? '');
  });
}
const ok = () => Response.json({ mail_subject: 's', mail_body: '<p>b</p>' });
const down = () => new Response(null, { status: 503 });

test('one failed detail call does not skip it behind the sequence cursor', async () => {
  const mails = await client((id) => (id === '2' ? down() : ok())).read('session');
  expect(mails.map((mail) => mail.id)).toEqual(['1']);
  await expect(client(down).read('session')).rejects.toThrow('inbox-provider-unavailable');
});

test('an oversized provider response is refused', async () => {
  const huge = () => new Response(new Uint8Array(MAX_RESPONSE_BYTES + 1));
  await expect(client(huge).read('session')).rejects.toThrow('inbox-provider-response-too-large');
});

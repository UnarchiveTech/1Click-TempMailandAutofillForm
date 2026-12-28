import { getAllProviderConfigs } from '@/utils/email/provider-client.js';
import { type BrevoEmailConfig, DEMO_SENDER, VERIFICATION_SUBJECT_PREFIX } from './brevo.js';

/** Process-local delivery for the loopback demo server. */
export function createLocalMail(now = Date.now) {
  const inboxes = new Map<string, { address: string; expires: number; messages: LocalMessage[] }>();
  const lifetime = 30 * 60_000;
  type LocalMessage = {
    id: string;
    from: string;
    from_name: string;
    subject: string;
    body_html: string;
    body_plain: string;
    received_at: number;
  };
  function sweepExpired() {
    const current = now();
    for (const [token, inbox] of inboxes) {
      if (inbox.expires <= current) inboxes.delete(token);
    }
  }
  return {
    sweepExpired,
    inbox: {
      async create(provider?: string, instanceId?: string) {
        sweepExpired();
        const config = getAllProviderConfigs().find(
          (item) =>
            item.operations.createInbox && item.emailFetching && (!provider || item.id === provider)
        );
        if (!config) throw new Error('local-provider-not-found');
        if (
          instanceId &&
          !config.multiInstance?.instances?.some((instance) => instance.id === instanceId)
        )
          throw new Error('local-instance-not-found');
        const token = crypto.randomUUID();
        let address: string;
        do {
          address = `${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}@local.test`;
        } while ([...inboxes.values()].some((inbox) => inbox.address === address));
        inboxes.set(token, { address, expires: now() + lifetime, messages: [] });
        return { address, token, provider: config.id, instanceId };
      },
      async read(token: string, since = 0) {
        sweepExpired();
        const inbox = inboxes.get(token);
        if (!inbox) throw new Error('local-inbox-not-found');
        return inbox.messages.filter((message) => Number(message.id) > since).slice(-40);
      },
    },
    async send(
      _config: BrevoEmailConfig,
      recipient: string,
      code: string,
      _fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
      confirmationLink?: URL
    ) {
      sweepExpired();
      const inbox = [...inboxes.values()].find((item) => item.address === recipient);
      if (!inbox || !/^\d{6}$/.test(code) || !confirmationLink)
        throw new Error('local-delivery-failed');
      inbox.messages.push({
        id: String(inbox.messages.length + 1),
        from: DEMO_SENDER,
        from_name: 'Unarchive',
        subject: `${VERIFICATION_SUBJECT_PREFIX}${code}`,
        body_html: '',
        body_plain: `Your verification code is ${code}.\n\nConfirm your email: ${confirmationLink.href}`,
        received_at: now(),
      });
    },
  };
}

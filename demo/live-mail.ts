import type { Email } from '@/utils/types.js';

async function call<T>(action: string, session?: string, code?: string): Promise<T> {
  const response = await fetch(`/api/demo-mail/${action}`, {
    method: 'POST',
    headers: session ? { authorization: `Bearer ${session}` } : undefined,
    body: code,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error('demo-mail-request-failed');
  return response.json() as Promise<T>;
}

export async function createLiveMail(provider?: string, instanceId?: string) {
  const params = new URLSearchParams();
  if (provider) params.set('provider', provider);
  if (instanceId) params.set('instance', instanceId);
  const query = params.toString();
  const inbox = await call<{
    session: string;
    address: string;
    expires: number;
    provider: string;
    instanceId?: string;
  }>(query ? `create?${query}` : 'create');
  return {
    address: inbox.address,
    expires: inbox.expires,
    provider: inbox.provider,
    instanceId: inbox.instanceId,
    send: (mode: 'signup' | 'login' | 'newsletter') => call(mode, inbox.session),
    poll: (since: number) =>
      call<{ messages: Email[]; confirmed?: 'signup' | 'login' | 'newsletter' | null }>(
        `poll?since=${since}`,
        inbox.session
      ),
    verify: (code: string) => call('verify', inbox.session, code),
  };
}

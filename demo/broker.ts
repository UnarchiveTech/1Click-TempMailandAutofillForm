import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import type {
  PreviewEnvironment,
  PreviewRequest,
  PreviewWindow,
} from '@/utils/browser/preview-api.js';
import { mailboxFromSnapshot } from '@/utils/storage/mailbox-record-storage.js';
import type { Email } from '@/utils/types.js';
import { createLiveMail } from './live-mail.js';
import { createWebDemoSeed } from './seed.js';

type DemoFrame = Window & PreviewWindow;
type Data = Record<string, unknown>;

/** One broker per workspace. Frames share only ephemeral demo state. */
export function createDemoHost(
  environment: PreviewEnvironment,
  frames: Record<'background' | 'extension' | 'sample', HTMLIFrameElement>,
  live: Awaited<ReturnType<typeof createLiveMail>>
) {
  const data: Record<string, Data> = {
    local: createWebDemoSeed(location.hostname, document.documentElement.lang, live),
    session: {},
    sync: {},
  };
  const alarms = new Map<string, Data>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let clipboard = '';
  let ready = false;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;
  const inboxes = new Map([['demo-inbox-1', { client: live, cursor: 0 }]]);
  let activeSignup = live;
  let sampleOtp: { otp: string; subject: string; recipient: string } | undefined;
  const publishedLinks = new Set<string>();
  const frame = (name: keyof typeof frames) => frames[name].contentWindow as DemoFrame;
  const role = (caller: Window) =>
    (Object.keys(frames) as Array<keyof typeof frames>).find((name) => frame(name) === caller);
  const sender = (caller: Window) => ({
    id: 'e2e-preview-extension',
    url:
      role(caller) === 'sample'
        ? frame('sample').location.href
        : 'chrome-extension://e2e-preview-extension/popup.html',
    tab: { id: 1, url: frame('sample').location.href, active: true, windowId: 1 },
    frameId: 0,
  });
  const emit = async (event: string, args: unknown[]) => {
    await Promise.all(
      Object.keys(frames).map(async (name) => {
        const target = frame(name as keyof typeof frames);
        if (typeof target.__previewDispatch === 'function')
          await target.__previewDispatch(event, args);
      })
    );
  };
  async function set(area: string, values: Data) {
    const changes: Data = {};
    for (const [key, value] of Object.entries(values)) {
      if (JSON.stringify(data[area][key]) === JSON.stringify(value)) continue;
      changes[key] = { oldValue: data[area][key], newValue: structuredClone(value) };
      data[area][key] = structuredClone(value);
    }
    if (Object.keys(changes).length) await emit('storage.onChanged', [changes, area]);
  }
  async function publish(id: string, client: typeof live, messages: Email[]) {
    const address = client.address;
    const storageKey = `storedEmailsByAddress_${id}`;
    const current = mailboxFromSnapshot(storageKey, data.local[storageKey], data.local);
    const known = new Set(current.map((mail) => mail.id));
    const incoming = messages
      .filter((mail) => !known.has(mail.id))
      .map((mail) => {
        const otp = extractOTP(mail.subject, mail.body_html || mail.body_plain || '');
        return { ...mail, otp, isOtp: !!otp, unread: true, original_inbox: address };
      });
    if (!incoming.length) return;
    for (const mail of incoming) {
      for (const link of mail.magicLinks ?? []) publishedLinks.add(link.url);
    }
    const bag = [...incoming, ...current]
      .sort((a, b) => b.received_at - a.received_at)
      .slice(0, 40);
    const otp = bag.find((mail) => mail.otp);
    // The worker attaches a link only after matching a delivered email to the
    // sample site's active challenge. Other inbox mail cannot fill its form.
    const verification = incoming.find(
      (mail) => client === activeSignup && mail.otp && mail.magicLinks?.length
    );
    if (verification?.otp) {
      sampleOtp = {
        otp: verification.otp,
        subject: verification.subject ?? '',
        recipient: address,
      };
    }
    await set('local', {
      [storageKey]: bag,
      emailStorageMetadata: {
        ...((data.local.emailStorageMetadata as Data) ?? {}),
        [id]: {
          messageCount: bag.length,
          unreadCount: bag.filter((mail) => mail.unread).length,
          latestReceivedAt: bag[0].received_at,
          latestOtpAt: otp?.received_at ?? 0,
          hasMagicLink: bag.some((mail) => mail.hasMagicLink),
          revision: Date.now(),
        },
      },
      latestOtp: otp && {
        otp: otp.otp,
        sender: otp.from,
        context: otp.subject,
        recipient: address,
        received_at: otp.received_at,
      },
    });
  }
  async function poll() {
    if (destroyed) return;
    try {
      await Promise.all(
        [...inboxes.entries()].map(async ([id, inbox]) => {
          if (Date.now() >= inbox.client.expires) return;
          try {
            const { messages, confirmed } = await inbox.client.poll(inbox.cursor);
            if (destroyed || inboxes.get(id) !== inbox) return;
            await publish(id, inbox.client, messages);
            if (confirmed && inbox.client === activeSignup) {
              frames.sample.contentWindow?.dispatchEvent(
                new CustomEvent('demo-mail-confirmed', { detail: confirmed })
              );
            }
            for (const message of messages) {
              inbox.cursor = Math.max(inbox.cursor, Number(message.id) || 0);
            }
          } catch {
            // Retry each inbox independently on the next poll.
          }
        })
      );
    } catch {
      // Provider outages and poll limits are transient within the inbox lifetime.
    } finally {
      if (!destroyed) pollTimer = setTimeout(() => void poll(), 11_000);
    }
  }
  const host = {
    environment,
    get ready() {
      return ready;
    },
    async request(caller: Window, { method, args }: PreviewRequest): Promise<unknown> {
      const callerRole = role(caller);
      if (!callerRole || caller.location.origin !== location.origin)
        throw new Error('Unknown demo frame');
      const [first, second] = args;
      if (method.startsWith('storage.')) {
        const [, area, operation] = method.split('.');
        if (!data[area]) throw new Error('Unknown storage area');
        if (operation === 'set') {
          const values = first as Data;
          if (area === 'local' && values.demoMode === true)
            throw new Error('demo-mode-unavailable');
          return set(area, values);
        }
        if (operation === 'setAccessLevel') return;
        const keys =
          first == null
            ? Object.keys(data[area])
            : typeof first === 'string'
              ? [first]
              : Array.isArray(first)
                ? (first as string[])
                : Object.keys(first as object);
        if (operation === 'get')
          return Object.fromEntries(
            keys
              .filter(
                (key) =>
                  key in data[area] || (first && !Array.isArray(first) && typeof first === 'object')
              )
              .map((key) => [
                key,
                key in data[area] ? structuredClone(data[area][key]) : (first as Data)[key],
              ])
          );
        if (operation === 'getBytesInUse')
          return new TextEncoder().encode(JSON.stringify(data[area])).length;
        if (operation === 'remove' || operation === 'clear') {
          const changes: Data = {};
          for (const key of keys) {
            changes[key] = { oldValue: data[area][key] };
            delete data[area][key];
          }
          await emit('storage.onChanged', [changes, area]);
          return;
        }
      }
      if (method === 'runtime.sendMessage') {
        const type = (first as { type?: string } | null)?.type;
        if (type === 'openSignupVerificationLink') {
          const url = (first as { url?: string }).url;
          if (callerRole !== 'extension' || !url || !publishedLinks.has(url)) {
            return { success: false, error: 'operation-failed' };
          }
          window.open(url, '_blank', 'noopener,noreferrer');
          return { success: true };
        }
        if (type === 'createAddress' || type === 'createAddressWithGesture') {
          try {
            const { provider, instanceId } = first as { provider?: string; instanceId?: string };
            const client = await createLiveMail(provider, instanceId);
            const id = crypto.randomUUID();
            const record = {
              id,
              address: client.address,
              provider: client.provider,
              accountStatus: 'active',
              createdAt: Date.now(),
              expiresAt: client.expires,
            };
            inboxes.set(id, { client, cursor: 0 });
            await set('local', {
              addresses: [...((data.local.addresses as Data[]) ?? []), record],
              emailStorageAddressIndex: {
                ...((data.local.emailStorageAddressIndex as Data) ?? {}),
                [id]: client.address,
              },
            });
            return { success: true, inbox: record };
          } catch {
            return { success: false, error: 'operation-failed' };
          }
        }
        if (type === 'checkEmails' && callerRole === 'extension') {
          const { addressId } = first as { addressId: string };
          if (!inboxes.has(addressId)) return { success: false, error: 'errors.addressNotFound' };
          const key = `storedEmailsByAddress_${addressId}`;
          return { success: true, messages: mailboxFromSnapshot(key, data.local[key], data.local) };
        }
        if (callerRole === 'background') {
          const replies = await Promise.all(
            ['extension', 'sample'].map((name) =>
              frame(name as 'extension' | 'sample').__previewDispatch?.('runtime.onMessage', [
                first,
                sender(caller),
              ])
            )
          );
          return replies.find((reply) => reply !== undefined);
        }
        if (!ready) throw new Error('Demo background is not ready');
        return frame('background').__previewDispatch('runtime.onMessage', [first, sender(caller)]);
      }
      if (method === 'runtime.getPlatformInfo') return { os: 'linux', arch: 'x86-64' };
      if (method === 'runtime.getContexts') return [];
      if (method === 'tabs.query' || method === 'tabs.get') {
        const tab = { id: 1, url: frame('sample').location.href, active: true, windowId: 1 };
        return method === 'tabs.query' ? [tab] : tab;
      }
      if (method === 'tabs.sendMessage')
        return frame('sample').__previewDispatch('runtime.onMessage', [second, sender(caller)]);
      if (method === 'tabs.create') {
        const url = new URL((first as { url: string }).url, environment.baseUrl);
        if (
          url.origin !== location.origin ||
          !url.pathname.startsWith(new URL(environment.baseUrl).pathname)
        )
          throw new Error('External tabs require the installed extension');
        return { id: 1, url: frame('sample').location.href };
      }
      if (method === 'tabs.update') return { id: 1, url: frame('sample').location.href };
      if (method === 'scripting.executeScript') {
        const details = first as { files?: string[]; func?: string };
        if (details.func) throw new Error('Function injection is unavailable in the website demo');
        for (const name of details.files ?? []) {
          if (name !== 'content-runtime.js') throw new Error('Unknown demo script');
          // The sample loads the current built runtime exactly once itself.
        }
        return [{ frameId: 0 }];
      }
      if (method === 'clipboard.writeText') {
        clipboard = String(first);
        return;
      }
      if (method === 'clipboard.readText') return clipboard;
      if (method === 'permissions.getAll')
        return { permissions: ['storage'], origins: [location.origin] };
      if (method === 'permissions.contains') return true;
      if (method === 'permissions.request' || method === 'permissions.remove') return false;
      if (method === 'alarms.getAll') return [...alarms.values()];
      if (method === 'alarms.get') return alarms.get(String(first));
      if (method === 'alarms.clear' || method === 'alarms.clearAll') {
        for (const name of method === 'alarms.clearAll' ? [...alarms.keys()] : [String(first)]) {
          clearTimeout(timers.get(name));
          timers.delete(name);
          alarms.delete(name);
        }
        return true;
      }
      if (method === 'alarms.create') {
        const name = typeof first === 'string' ? first : '';
        const details = (typeof first === 'string' ? second : first) as {
          when?: number;
          delayInMinutes?: number;
          periodInMinutes?: number;
        };
        clearTimeout(timers.get(name));
        const scheduledTime =
          details.when ??
          Date.now() + (details.delayInMinutes ?? details.periodInMinutes ?? 0) * 60_000;
        alarms.set(name, { name, ...details, scheduledTime });
        const delay = Math.max(1000, Math.min(2_147_483_647, scheduledTime - Date.now()));
        timers.set(
          name,
          setTimeout(() => {
            alarms.delete(name);
            timers.delete(name);
            void emit('alarms.onAlarm', [{ name, ...details, scheduledTime }]).catch(console.error);
          }, delay)
        );
        return;
      }
      if (method === 'notifications.getPermissionLevel') return 'denied';
      if (method === 'notifications.getAll') return {};
      if (method === 'notifications.clear') return false;
      if (method === 'notifications.create') return 'demo-notification';
      if (
        method === 'cookies.getAll' ||
        method === 'commands.getAll' ||
        method === 'declarativeNetRequest.getSessionRules'
      )
        return [];
      if (method === 'cookies.get') return null;
      if (method === 'windows.getCurrent') return { id: 1, type: 'normal' };
      if (method === 'windows.getAll') return [{ id: 1, type: 'normal' }];
      if (method === 'offscreen.hasDocument') return false;
      if (
        /^(action\.|contextMenus\.|omnibox\.|sidePanel\.|declarativeNetRequest\.update)/.test(
          method
        )
      )
        return;
      throw new Error(`Unavailable website demo API: ${method}`);
    },
    async start() {
      const started = Date.now();
      while (
        frame('background').__previewMessageListeners?.() < 1 ||
        !frame('background').__previewMessageListeners
      ) {
        if (Date.now() - started > 15_000) throw new Error('Demo background startup timed out');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      ready = true;
      void poll();
    },
    sampleAddress() {
      return activeSignup.address;
    },
    async deliver(mode: 'signup' | 'login' | 'newsletter', address: string) {
      const selected = [...inboxes.values()].find(
        (inbox) => inbox.client.address.toLowerCase() === address.toLowerCase()
      );
      if (!selected) {
        throw new Error('demo-address-mismatch');
      }
      sampleOtp = undefined;
      activeSignup = selected.client;
      await selected.client.send(mode);
    },
    async verify(code: string) {
      await activeSignup.verify(code);
    },
    async fillSampleOtp() {
      if (!sampleOtp) return false;
      const reply = (await frame('sample').__previewDispatch('runtime.onMessage', [
        { type: 'fillOTP', ...sampleOtp, sender: `security@${location.hostname}` },
        sender(frame('extension')),
      ])) as { handled?: boolean } | undefined;
      return !!reply?.handled;
    },
    destroy() {
      destroyed = true;
      clearTimeout(pollTimer);
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      alarms.clear();
      clipboard = '';
      ready = false;
    },
  };
  return host;
}

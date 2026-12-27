import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { parseStringList } from '@/utils/storage/rmw.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { hostMatchesDomainScope } from '@/utils/validation.js';

export type WebmcpAccessChoice = 'always' | 'once' | 'never';
const onceKey = (tabId: number) => `webmcpOnce_${tabId}`;
const onceInboxKey = (tabId: number) => `webmcpOnceInbox_${tabId}`;

function webHost(url: string): string {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid-site');
  return parsed.hostname.toLowerCase();
}

/** Exact-host decisions override inherited legacy domain grants. */
export function persistentWebmcpAccess(host: string, grants: unknown, decisions: unknown): boolean {
  const decision =
    decisions && typeof decisions === 'object'
      ? (decisions as Record<string, unknown>)[host]
      : undefined;
  if (decision === 'never' || decision === 'once') return false;
  if (decision === 'always') return true;
  return parseStringList(grants).some((grant) => hostMatchesDomainScope(host, grant));
}

export async function getWebmcpAccessChoice(
  tabId: number,
  url: string
): Promise<WebmcpAccessChoice | null> {
  const host = webHost(url);
  const stored = await browser.storage.local.get(['webmcpAccessList', 'webmcpSiteDecisions']);
  if (persistentWebmcpAccess(host, stored.webmcpAccessList, stored.webmcpSiteDecisions))
    return 'always';
  const decision =
    stored.webmcpSiteDecisions && typeof stored.webmcpSiteDecisions === 'object'
      ? (stored.webmcpSiteDecisions as Record<string, unknown>)[host]
      : undefined;
  if (decision === 'never') return 'never';
  if (decision !== 'once') return null;
  const key = onceKey(tabId);
  const session = await browser.storage.session.get(key);
  return session[key] === url ? 'once' : null;
}

export async function clearWebmcpOnce(tabId: number): Promise<void> {
  await browser.storage.session.remove(onceKey(tabId));
  await browser.storage.session.remove(onceInboxKey(tabId));
}

/** Legacy grants without an explicit inbox binding fail closed until re-approved. */
export async function getWebmcpInboxScope(tabId: number, url: string): Promise<string | null> {
  const choice = await getWebmcpAccessChoice(tabId, url);
  if (choice === 'once') {
    const key = onceInboxKey(tabId);
    const result = await browser.storage.session.get(key);
    return typeof result[key] === 'string' ? result[key] : null;
  }
  if (choice !== 'always') return null;
  const { webmcpInboxScopes } = await browser.storage.local.get('webmcpInboxScopes');
  const value =
    webmcpInboxScopes && typeof webmcpInboxScopes === 'object'
      ? (webmcpInboxScopes as Record<string, unknown>)[webHost(url)]
      : undefined;
  return typeof value === 'string' ? value : null;
}

/** Only a gesture-confirmed tool-created inbox may replace an existing binding. */
export async function bindCreatedWebmcpInbox(
  tabId: number,
  url: string,
  addressId: string
): Promise<void> {
  await withLock('webmcp_access_lock', async () => {
    if (!(await isWebmcpAccessAllowed(tabId, url))) throw new Error('site-changed');
    const choice = await getWebmcpAccessChoice(tabId, url);
    if (choice === 'once') {
      await writeWithRetry({ [onceInboxKey(tabId)]: addressId }, { area: browser.storage.session });
    } else if (choice === 'always') {
      const { webmcpInboxScopes } = await browser.storage.local.get('webmcpInboxScopes');
      const scopes =
        webmcpInboxScopes &&
        typeof webmcpInboxScopes === 'object' &&
        !Array.isArray(webmcpInboxScopes)
          ? webmcpInboxScopes
          : {};
      await writeWithRetry({ webmcpInboxScopes: { ...scopes, [webHost(url)]: addressId } });
    }
  });
}

export async function setWebmcpAccessChoice(
  tabId: number,
  url: string,
  choice: WebmcpAccessChoice
): Promise<void> {
  const host = webHost(url);
  const tab = await browser.tabs.get(tabId);
  if (tab.url !== url || tab.status === 'loading') throw new Error('site-changed');
  await withLock('webmcp_access_lock', async () => {
    // Revoke a previous tab grant before changing the persistent decision.
    await clearWebmcpOnce(tabId);
    const stored = await browser.storage.local.get([
      'webmcpSiteDecisions',
      'webmcpInboxScopes',
      'activeAddressId',
    ]);
    const raw = stored.webmcpSiteDecisions;
    const decisions = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const scopes =
      stored.webmcpInboxScopes &&
      typeof stored.webmcpInboxScopes === 'object' &&
      !Array.isArray(stored.webmcpInboxScopes)
        ? { ...stored.webmcpInboxScopes }
        : {};
    // A scope is captured by the explicit permission action, never by a later read.
    delete (scopes as Record<string, unknown>)[host];
    if (choice === 'always' && typeof stored.activeAddressId === 'string')
      (scopes as Record<string, unknown>)[host] = stored.activeAddressId;
    await writeWithRetry({
      webmcpSiteDecisions: { ...decisions, [host]: choice },
      webmcpInboxScopes: scopes,
    });
    if (choice === 'once') {
      await writeWithRetry({ [onceKey(tabId)]: url }, { area: browser.storage.session });
      if (typeof stored.activeAddressId === 'string')
        await writeWithRetry(
          { [onceInboxKey(tabId)]: stored.activeAddressId },
          { area: browser.storage.session }
        );
      const liveTab = await browser.tabs.get(tabId);
      if (liveTab.url !== url || liveTab.status === 'loading') {
        await clearWebmcpOnce(tabId);
        throw new Error('site-changed');
      }
    }
    // A grant can be made after document_start; activate its existing bridge.
    try {
      await browser.tabs.sendMessage(tabId, { type: 'webmcpAccessChanged' });
    } catch {
      /* No bridge on restricted/unloaded pages; the next navigation retries. */
    }
  });
}

/** Called only with browser-supplied sender context, never page arguments. */
export async function isWebmcpAccessAllowed(
  tabId: number | undefined,
  url: string
): Promise<boolean> {
  if (typeof tabId !== 'number') return false;
  try {
    webHost(url);
  } catch {
    return false;
  }
  const choice = await getWebmcpAccessChoice(tabId, url);
  if (choice === 'always') return true;
  if (choice !== 'once') return false;
  const tab = await browser.tabs.get(tabId);
  return tab.url === url && tab.status !== 'loading';
}

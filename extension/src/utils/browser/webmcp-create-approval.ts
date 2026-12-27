/**
 * A website's WebMCP agent may create an inbox only after the user approves that
 * exact request inside an extension page. Opening the popup authorizes nothing.
 */
import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';

export const WEBMCP_CREATE_REQUEST_KEY = 'webmcpCreateRequest';
const APPROVAL_KEY = 'webmcpCreateApproval';
const REQUEST_TTL_MS = 2 * 60_000;
const LOCK = 'webmcp_access_lock';
const PROMPTED_KEY = 'webmcpPromptedAt';
const PROMPT_GAP_MS = 60_000;

export interface WebmcpCreateRequest {
  id: string;
  tabId: number;
  host: string;
  expiresAt: number;
}

type Approval = Omit<WebmcpCreateRequest, 'id'>;

/**
 * One interruption per site per minute, so a page cannot loop the extension UI.
 */
export async function claimWebmcpPrompt(host: string): Promise<boolean> {
  return withLock(LOCK, async () => {
    const stored = await browser.storage.session.get([PROMPTED_KEY]);
    const now = Date.now();
    const recent = Object.entries(
      (stored[PROMPTED_KEY] as Record<string, number> | undefined) ?? {}
    ).filter(([, at]) => now - at < PROMPT_GAP_MS);
    if (recent.some(([prompted]) => prompted === host)) return false;
    await browser.storage.session.set({
      [PROMPTED_KEY]: Object.fromEntries([...recent, [host, now]]),
    });
    return true;
  });
}

/**
 * Ask the user about one create request.
 * @returns false while another request is still waiting, which is left as it is
 * so the dialog cannot change under the user's click.
 */
export async function requestWebmcpCreate(tabId: number, host: string): Promise<boolean> {
  return withLock(LOCK, async () => {
    if (await readWebmcpCreateRequest()) return false;
    const request: WebmcpCreateRequest = {
      id: crypto.randomUUID(),
      tabId,
      host,
      expiresAt: Date.now() + REQUEST_TTL_MS,
    };
    await browser.storage.session.set({ [WEBMCP_CREATE_REQUEST_KEY]: request });
    return true;
  });
}

export async function readWebmcpCreateRequest(): Promise<WebmcpCreateRequest | null> {
  const stored = await browser.storage.session.get([WEBMCP_CREATE_REQUEST_KEY]);
  const request = stored[WEBMCP_CREATE_REQUEST_KEY] as WebmcpCreateRequest | undefined;
  return request && request.expiresAt > Date.now() ? request : null;
}

/** The user's answer. A stale or replaced request id changes nothing. */
export async function resolveWebmcpCreate(id: string, approved: boolean): Promise<boolean> {
  return withLock(LOCK, async () => {
    const request = await readWebmcpCreateRequest();
    if (!request || request.id !== id) return false;
    await browser.storage.session.remove([WEBMCP_CREATE_REQUEST_KEY]);
    if (approved) {
      const approval: Approval = {
        tabId: request.tabId,
        host: request.host,
        expiresAt: Date.now() + REQUEST_TTL_MS,
      };
      await browser.storage.session.set({ [APPROVAL_KEY]: approval });
    }
    return true;
  });
}

/** Single use, and only for the tab and site the user was shown. */
export async function consumeWebmcpCreateApproval(tabId: number, host: string): Promise<boolean> {
  return withLock(LOCK, async () => {
    const stored = await browser.storage.session.get([APPROVAL_KEY]);
    const approval = stored[APPROVAL_KEY] as Approval | undefined;
    if (!approval || approval.tabId !== tabId || approval.host !== host) return false;
    await browser.storage.session.remove([APPROVAL_KEY]);
    return approval.expiresAt > Date.now();
  });
}

import { browser } from 'wxt/browser';
import {
  FEATURE_MODE_KEY,
  WEBSITE_ACCESS,
  WEBSITE_ACCESS_GRANTED_KEY,
  websiteAutofillEnabled,
} from '@/features/settings/feature-mode.js';
import { CONTENT_GATE_FILE } from '@/utils/content/content-script-files.js';
import { logError } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

const scripts = [
  { id: 'website-autofill', js: [CONTENT_GATE_FILE], allFrames: true, runAt: 'document_end' },
  { id: 'website-user-agent', js: ['content-scripts/ua-spoof.js'], runAt: 'document_start' },
  { id: 'website-assistant', js: ['content-scripts/webmcp-bridge.js'], runAt: 'document_start' },
] as const;

async function stopPageScripts() {
  const tabs = (await browser.tabs?.query({})) ?? [];
  await Promise.allSettled(
    tabs.flatMap((tab) =>
      typeof tab.id === 'number'
        ? [browser.tabs.sendMessage(tab.id, { type: 'websiteAutofillShutdown' })]
        : []
    )
  );
}

/**
 * Keeps page scripts out of storage.local. Chrome enforces this; a browser
 * without the method leaves storage readable by content scripts.
 */
function restrictStorageToExtensionPages() {
  const area = browser.storage.local as {
    setAccessLevel?: (options: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void>;
  };
  void area
    .setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })
    .catch((error) => logError('Could not restrict storage access', error));
}

export async function syncWebsiteContentScripts() {
  await withLock('website_content_scripts_lock', async () => {
    const previous = await browser.storage.local.get(WEBSITE_ACCESS_GRANTED_KEY);
    const granted = await browser.permissions.contains(WEBSITE_ACCESS);
    // Unregistering affects future documents. Existing frames receive the
    // grant transition through storage even after their origin loses access.
    if (previous[WEBSITE_ACCESS_GRANTED_KEY] !== granted)
      await writeWithRetry({ [WEBSITE_ACCESS_GRANTED_KEY]: granted });

    // A missing or initially false grant is valid for explicit activeTab fills.
    const revoked = previous[WEBSITE_ACCESS_GRANTED_KEY] === true && !granted;
    if (revoked || !(await websiteAutofillEnabled())) await stopPageScripts();

    if (typeof browser.scripting?.getRegisteredContentScripts !== 'function') return;
    const ids = scripts.map(({ id }) => id);
    const registered = await browser.scripting.getRegisteredContentScripts({ ids });
    const enable = granted && (await websiteAutofillEnabled());
    if (!enable) {
      if (registered.length)
        await browser.scripting.unregisterContentScripts({ ids: registered.map(({ id }) => id) });
      return;
    }
    const missing = scripts.filter(({ id }) => !registered.some((entry) => entry.id === id));
    if (missing.length)
      await browser.scripting.registerContentScripts(
        missing.map((script) => ({
          ...script,
          js: [...script.js],
          matches: WEBSITE_ACCESS.origins,
        }))
      );
  });
}

export function setupWebsiteAccess() {
  restrictStorageToExtensionPages();
  const sync = () => {
    void syncWebsiteContentScripts().catch((error) =>
      logError('Failed to reconcile website content scripts', error)
    );
  };
  browser.permissions.onAdded?.addListener(sync);
  browser.permissions.onRemoved?.addListener(sync);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const grant = changes[WEBSITE_ACCESS_GRANTED_KEY];
    if (grant?.oldValue === true && grant.newValue === false)
      void stopPageScripts().catch((error) => logError('Failed to stop page scripts', error));
    if (changes[FEATURE_MODE_KEY] || changes.autofillFeatureEnabled) sync();
  });
  sync();
}

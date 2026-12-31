import type { TestExtensionPage } from 'extkitjs';

/**
 * Makes a tab the active one in this extension page's window. ExtKitJS opens each `openPage` in a
 * window of its own, so activating alone leaves the extension looking at its own window.
 */
export async function activateTab(page: TestExtensionPage, urlPart: string) {
  await page.evaluate(`(async () => {
    const api = globalThis.browser ?? chrome;
    const own = await api.tabs.getCurrent();
    const tab = (await api.tabs.query({})).find((t) => (t.url ?? '').includes(${JSON.stringify(urlPart)}));
    if (tab.windowId !== own.windowId)
      await api.tabs.move(tab.id, { windowId: own.windowId, index: -1 });
    await api.tabs.update(tab.id, { active: true });
  })()`);
}

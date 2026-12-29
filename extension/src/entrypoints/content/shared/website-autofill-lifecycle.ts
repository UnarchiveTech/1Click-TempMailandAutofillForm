import { browser } from 'wxt/browser';
import { isTrustedContentScriptMessage } from '@/utils/content/content-message-guard.js';

/** The background decides when page scripts must stop; they cannot watch storage. */
export function watchWebsiteAutofillShutdown(shutdown: () => void): () => void {
  let listening = true;
  const onMessage = (message: unknown, sender: { id?: string }): undefined => {
    if (!isTrustedContentScriptMessage(message, sender.id, browser.runtime.id)) return;
    const runtimeMessage = message as { type: string };
    if (runtimeMessage.type === 'websiteAutofillShutdown' && listening) {
      unsubscribe();
      shutdown();
    }
  };
  function unsubscribe() {
    if (!listening) return;
    listening = false;
    browser.runtime.onMessage.removeListener(onMessage);
  }
  browser.runtime.onMessage.addListener(onMessage);
  return unsubscribe;
}

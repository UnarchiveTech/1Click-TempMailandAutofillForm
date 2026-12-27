import { browser } from 'wxt/browser';
import {
  FEATURE_MODE_KEY,
  WEBSITE_ACCESS_GRANTED_KEY,
  websiteAutofillEnabled,
} from '@/features/settings/feature-mode.js';

export function watchWebsiteAutofillShutdown(shutdown: () => void): () => void {
  let listening = true;
  const stop = () => {
    if (!listening) return;
    unsubscribe();
    shutdown();
  };
  const onChanged: Parameters<typeof browser.storage.onChanged.addListener>[0] = (
    changes,
    area
  ) => {
    if (area !== 'local') return;
    const grant = changes[WEBSITE_ACCESS_GRANTED_KEY];
    // A missing or initially false grant is valid for explicit activeTab fills.
    if (grant?.oldValue === true && grant.newValue === false) stop();
    else if (changes[FEATURE_MODE_KEY] || changes.autofillFeatureEnabled)
      void websiteAutofillEnabled()
        .then((enabled) => {
          if (!enabled) stop();
        })
        .catch(stop);
  };
  function unsubscribe() {
    if (!listening) return;
    listening = false;
    browser.storage.onChanged.removeListener(onChanged);
  }
  browser.storage.onChanged.addListener(onChanged);
  return unsubscribe;
}

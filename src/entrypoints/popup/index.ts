import { mount } from 'svelte';
import { browser } from 'wxt/browser';
import { getAddressColor, updateAddressColors } from '@/features/settings/address-color.js';
import { applyCustomColor, applyTheme } from '@/features/theme/theme-actions.js';
import { pickInitialAddress } from '@/utils/address/address-status.js';
import { logError } from '@/utils/logger.js';
import { watchUiPresence } from '@/utils/storage/mail-expected.js';
import { parseStringRecord } from '@/utils/storage/rmw.js';
import { filterPersistedAddresses } from '@/utils/storage/storage-keys.js';
import App from './Popup.svelte';
import '../../styles.css';

const api =
  (window as { browser?: unknown }).browser ?? (window as { chrome?: unknown }).chrome ?? {};
(window as { browser?: unknown; chrome?: unknown }).browser = api;
(window as { browser?: unknown; chrome?: unknown }).chrome = api;

const target = document.getElementById('app');
if (target) {
  void (async () => {
    try {
      const saved = await browser.storage.local.get([
        'themeMode',
        'contrastLevel',
        'customColor',
        'addressColorThemeEnabled',
        'addressColors',
        'activeAddressId',
        'addresses',
      ]);
      const { themeMode, contrastLevel, customColor } = saved;
      applyTheme(
        themeMode === 'dark' || themeMode === 'light' ? themeMode : 'system',
        contrastLevel === 'medium' || contrastLevel === 'high' ? contrastLevel : 'standard'
      );
      let accent = typeof customColor === 'string' ? customColor : '';
      if (saved.addressColorThemeEnabled === true) {
        const inbox = pickInitialAddress(
          filterPersistedAddresses(saved.addresses),
          saved.activeAddressId
        );
        const colors = parseStringRecord(saved.addressColors);
        let persisted: Promise<Record<string, string>> | undefined;
        accent = getAddressColor(inbox?.address ?? '', inbox?.id, colors, accent, (update) => {
          persisted = updateAddressColors((current) =>
            inbox && current[inbox.id] ? current : update(current)
          );
        });
        if (persisted && inbox) {
          try {
            const updated = await persisted;
            accent = updated[inbox.id] ?? accent;
          } catch (error) {
            logError('Could not save the generated popup accent', error);
          }
        }
      }
      if (accent) await applyCustomColor(accent);
    } catch (error) {
      logError('Could not preload the popup theme', error);
    }
    mount(App, { target });
    watchUiPresence();
  })();
}

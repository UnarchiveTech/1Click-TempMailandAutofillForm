import { readable } from 'svelte/store';
import { browser } from 'wxt/browser';
import {
  type AddressTagDefinition,
  getAddressTagCatalog,
} from '@/utils/email/email-label-catalog.js';

export const addressTagCatalogStore = readable<AddressTagDefinition[]>([], (set) => {
  let revision = 0;
  const refresh = () => {
    const requested = ++revision;
    void getAddressTagCatalog()
      .then((tags) => {
        if (requested === revision) set(tags);
      })
      .catch(() => {});
  };
  const onChanged: Parameters<typeof browser.storage.onChanged.addListener>[0] = (
    changes,
    area
  ) => {
    if (area === 'local' && (changes.emailLabelCatalog || changes.mailboxTagCatalog)) refresh();
  };
  browser.storage.onChanged.addListener(onChanged);
  refresh();
  return () => {
    revision++;
    browser.storage.onChanged.removeListener(onChanged);
  };
});

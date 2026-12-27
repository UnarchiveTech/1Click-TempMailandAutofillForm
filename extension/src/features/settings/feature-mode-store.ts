import { readable } from 'svelte/store';
import { browser } from 'wxt/browser';
import { logError } from '@/utils/logger.js';
import { FEATURE_MODE_KEY, parseFeatureMode } from './feature-mode.js';

export const featureMode = readable(parseFeatureMode(undefined), (set) => {
  let live = true;
  let changed = false;
  const onChanged: Parameters<typeof browser.storage.onChanged.addListener>[0] = (
    changes,
    area
  ) => {
    if (area !== 'local' || !changes[FEATURE_MODE_KEY]) return;
    changed = true;
    set(parseFeatureMode(changes[FEATURE_MODE_KEY].newValue));
  };
  browser.storage.onChanged.addListener(onChanged);
  void browser.storage.local
    .get(FEATURE_MODE_KEY)
    .then((data) => {
      if (live && !changed) set(parseFeatureMode(data[FEATURE_MODE_KEY]));
    })
    .catch((error) => logError('Failed to read feature mode', error));
  return () => {
    live = false;
    browser.storage.onChanged.removeListener(onChanged);
  };
});

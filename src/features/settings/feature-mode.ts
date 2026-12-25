import { browser } from 'wxt/browser';
import type { View } from '@/features/types/view-types.js';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

export const FEATURE_MODE_KEY = 'featureMode';
export const WEBSITE_ACCESS = { origins: ['<all_urls>'] };
export const WEBSITE_ACCESS_GRANTED_KEY = 'websiteAccessGranted';

export const EXTENDED_FEATURES = [
  'autofill',
  'organize',
  'activity',
  'automation',
  'advanced',
] as const;
export type ExtendedFeature = (typeof EXTENDED_FEATURES)[number];
export const PREVIEW_FEATURES = ['autofill', 'organize', 'automation'] as const;
export type PreviewFeature = (typeof PREVIEW_FEATURES)[number];
export type FeatureMode = {
  mode: 'minimal' | 'extended';
  features: Record<ExtendedFeature, boolean>;
  minimalFeatures?: Partial<Record<PreviewFeature, boolean>>;
};
export type FeatureModePatch = {
  mode?: FeatureMode['mode'];
  features?: Partial<FeatureMode['features']>;
  minimalFeatures?: FeatureMode['minimalFeatures'];
};

export const DEFAULT_FEATURES: FeatureMode['features'] = {
  autofill: true,
  organize: true,
  activity: true,
  automation: true,
  advanced: true,
};

export function parseFeatureMode(value: unknown): FeatureMode {
  const stored = value as Partial<FeatureMode> | null | undefined;
  return {
    // Existing installations without a mode keep their current experience.
    mode: stored?.mode === 'minimal' ? 'minimal' : 'extended',
    features: {
      autofill: stored?.features?.autofill !== false,
      organize: stored?.features?.organize !== false,
      activity: stored?.features?.activity !== false,
      automation: stored?.features?.automation !== false,
      advanced: stored?.features?.advanced !== false,
    },
    ...(stored?.minimalFeatures && {
      minimalFeatures: Object.fromEntries(
        PREVIEW_FEATURES.filter((feature) => stored.minimalFeatures?.[feature] === true).map(
          (feature) => [feature, true]
        )
      ),
    }),
  };
}

export function hasFeature(mode: FeatureMode, feature: ExtendedFeature): boolean {
  return mode.mode === 'extended'
    ? mode.features[feature]
    : feature !== 'activity' && feature !== 'advanced' && mode.minimalFeatures?.[feature] === true;
}

export function featureForView(view: View): ExtendedFeature | undefined {
  switch (view) {
    case 'autofill':
    case 'identities':
    case 'loginInfo':
      return 'autofill';
    case 'organize':
    case 'tagManagement':
    case 'labelManagement':
    case 'filtersManagement':
      return 'organize';
    case 'analytics':
      return 'activity';
    case 'automation':
      return 'automation';
    case 'diagnostics':
    case 'constantsSettings':
    case 'storagePerformance':
    case 'playground':
      return 'advanced';
    default:
      return undefined;
  }
}

export function allowsView(mode: FeatureMode, view: View): boolean {
  const feature = featureForView(view);
  return !feature || hasFeature(mode, feature);
}

export async function isFeatureEnabled(feature: ExtendedFeature): Promise<boolean> {
  const stored = await browser.storage.local.get(FEATURE_MODE_KEY);
  return hasFeature(parseFeatureMode(stored[FEATURE_MODE_KEY]), feature);
}

export function isWebsiteAutofillEnabled(data: Record<string, unknown>): boolean {
  return (
    data.autofillFeatureEnabled !== false &&
    hasFeature(parseFeatureMode(data[FEATURE_MODE_KEY]), 'autofill')
  );
}

export async function websiteAutofillEnabled(): Promise<boolean> {
  const stored = await browser.storage.local.get([FEATURE_MODE_KEY, 'autofillFeatureEnabled']);
  return isWebsiteAutofillEnabled(stored);
}

export function applyFeatureModePatch(current: FeatureMode, patch: FeatureModePatch): FeatureMode {
  return {
    mode: patch.mode ?? current.mode,
    features: { ...current.features, ...patch.features },
    ...((current.minimalFeatures || patch.minimalFeatures) && {
      minimalFeatures: { ...current.minimalFeatures, ...patch.minimalFeatures },
    }),
  };
}

export function saveFeatureMode(patch: FeatureModePatch): Promise<void> {
  return withLock('feature_mode_lock', async () => {
    const stored = await browser.storage.local.get(FEATURE_MODE_KEY);
    const current = parseFeatureMode(stored[FEATURE_MODE_KEY]);
    await writeWithRetry({ [FEATURE_MODE_KEY]: applyFeatureModePatch(current, patch) });
  });
}

export async function initializeFeatureMode(): Promise<void> {
  await withLock('feature_mode_lock', async () => {
    const stored = await browser.storage.local.get(FEATURE_MODE_KEY);
    if (stored[FEATURE_MODE_KEY] === undefined)
      await writeWithRetry({
        [FEATURE_MODE_KEY]: { mode: 'minimal', features: DEFAULT_FEATURES },
      });
  });
}

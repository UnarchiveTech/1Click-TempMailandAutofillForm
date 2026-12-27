import { expect, test } from 'bun:test';
import config from '../../../wxt.config';

test('Firefox keeps website access requestable on the supported pre-128 releases', async () => {
  const manifestFor = config.manifest;
  if (typeof manifestFor !== 'function') throw new Error('Expected a browser-specific manifest');
  const env = {
    command: 'build',
    browser: 'firefox',
    manifestVersion: 3,
  } as const;
  const before = process.env.FIREFOX_LEGACY_BUILD;
  let legacy: ReturnType<typeof manifestFor>;
  try {
    process.env.FIREFOX_LEGACY_BUILD = '1';
    legacy = manifestFor({ ...env, mode: 'production' });
  } finally {
    if (before === undefined) delete process.env.FIREFOX_LEGACY_BUILD;
    else process.env.FIREFOX_LEGACY_BUILD = before;
  }
  const manifest = await legacy;
  expect(manifest.optional_permissions?.map(String)).toEqual(['<all_urls>']);
  expect(manifest.host_permissions ?? []).not.toContain('<all_urls>');
  expect(manifest.permissions ?? []).not.toContain('<all_urls>');
  expect(manifest.browser_specific_settings?.gecko).toMatchObject({
    strict_min_version: '115.0',
  });
  expect(manifest.browser_specific_settings?.gecko).not.toHaveProperty(
    'data_collection_permissions'
  );

  const listing = await manifestFor({ ...env, mode: 'production' });
  expect(listing.optional_permissions?.map(String)).toEqual(['<all_urls>']);
  expect(listing.browser_specific_settings?.gecko).toMatchObject({
    strict_min_version: '128.0',
  });
  expect(listing.browser_specific_settings?.gecko).toHaveProperty('data_collection_permissions');

  for (const browser of ['chrome', 'safari'] as const) {
    const other = await manifestFor({
      command: 'build',
      mode: 'production',
      browser,
      manifestVersion: 3,
    });
    expect(other.optional_host_permissions).toContain('<all_urls>');
  }
});

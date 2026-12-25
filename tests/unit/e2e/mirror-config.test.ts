import { describe, expect, test } from 'bun:test';
import nativeConfig from '../../../playwright.config';
import mirrorConfig from '../../../playwright.mirror.config';
import { screenshotsEnabled, screenshotTestIgnore } from '../../e2e/screenshot-policy';

describe('browser scenario discovery parity', () => {
  test('every engine schedules the same scenarios as native Chromium', () => {
    expect(mirrorConfig.testDir).toBe(nativeConfig.testDir);
    expect(mirrorConfig.testMatch).toBe(nativeConfig.testMatch);
    expect(mirrorConfig.testIgnore).toEqual(nativeConfig.testIgnore);
    for (const project of mirrorConfig.projects ?? []) {
      expect(project.testDir).toBeUndefined();
      expect(project.testMatch).toBeUndefined();
      expect(project.testIgnore).toBeUndefined();
      expect(project.metadata?.preview).toBe(true);
      expect(project.metadata?.lane).toBe('engine-preview');
    }
  });

  test('only screenshot-dependent files are excluded from screenshot-free runs', () => {
    expect(nativeConfig.testIgnore).toEqual(
      screenshotTestIgnore(screenshotsEnabled, process.env.E2E_SKIP_DOCS_SCREENSHOTS === '1')
    );
    if (!screenshotsEnabled) {
      expect(nativeConfig.use?.screenshot).toBe('off');
      expect(nativeConfig.use?.trace).toBe('off');
      expect(nativeConfig.use?.video).toBe('off');
      expect(mirrorConfig.use?.screenshot).toBe('off');
      expect(mirrorConfig.use?.trace).toBe('off');
    }
  });

  test('ordinary PRs skip docs capture while keeping the visual regression spec', () => {
    expect(screenshotTestIgnore(true, true)).toEqual(['**/docs-screenshots.e2e.ts']);
    expect(screenshotTestIgnore(true, false)).toBeUndefined();
    expect(screenshotTestIgnore(false, true)).toContain('**/avatar-geometry.e2e.ts');
  });

  test('each build is paired with its corresponding browser engine', () => {
    expect(
      mirrorConfig.projects?.map((project) => ({
        target: project.metadata?.target,
        engine: project.use?.browserName,
      }))
    ).toEqual([
      { target: 'chrome', engine: 'chromium' },
      { target: 'firefox', engine: 'firefox' },
      { target: 'safari', engine: 'webkit' },
    ]);
  });

  test('only the preview runner enables serving extension builds over loopback', () => {
    expect(mirrorConfig.webServer).toMatchObject({
      env: { E2E_SERVE_PREVIEW: '1' },
      url: expect.stringMatching(/\/__e2e__\/ready$/),
    });
    expect(nativeConfig.webServer).not.toHaveProperty('env.E2E_SERVE_PREVIEW');
  });
});

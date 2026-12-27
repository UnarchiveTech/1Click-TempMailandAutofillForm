/**
 * generate-store-listings.ts - derive the Firefox, Edge, and Safari App Store
 * listing files from the Chrome Web Store listing.
 *
 * WHY. `generate-locale-messages.ts` already owns ONE source of truth for the
 * store text (`src/locales/<code>.json`: `actionTitle.tempMailAndAutofill`,
 * `manifest.extDescription`, `store.detail`, `store.caption.*`) and emits
 * `store-listing/<code>.json` for the Chrome dashboard. Firefox and Edge take
 * the same strings with different field names and limits, so copying them by
 * hand into two more dashboards (times eight locales) is exactly how the three
 * listings drift apart. This script re-reads the generated Chrome listing and
 * writes one file per store per locale, validating each store's limits.
 *
 * WHAT EACH STORE TAKES (verified against the stores' docs):
 *   - Firefox: name, summary (<= 250 chars), long description (Markdown), and
 *     one ordered screenshot set whose captions can be localized. Screenshots
 *     are recommended at 1280x800; any size is accepted.
 *   - Edge: the extension NAME and SHORT DESCRIPTION come from the manifest
 *     (`__MSG_extName__` / `__MSG_extDescription__`) and are read-only in
 *     Partner Center; the per-language description must be 250-10 000 chars;
 *     at most SIX screenshots, each exactly 640x480 or 1280x800.
 *   - Safari App Store: the 1Click brand, localized subtitle, plain-text
 *     description, and localized search keywords. Store images are separate.
 *
 * The screenshots are shared: `store-listing/<code>.json` already records the
 * curated order (mailbox-overview first) and the -light.png file names. This
 * script copies that order verbatim, so all three stores tell the same story.
 * It WARNS (does not fail) when a screenshot's pixel size cannot satisfy a
 * store, because the images are captured by the docs pipeline and resized/
 * recomposited by hand before upload - the text files are still correct.
 *
 * Run: `bun run generate-store-listings`. Use --check to verify the existing
 * Firefox, Edge, and Safari files. Chrome artifacts are generated separately.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lookup } from './generate-locale-messages';

const ROOT = join(import.meta.dir, '../../extension');
const LISTING_DIR = join(ROOT, 'store-listing');
const LOCALES_DIR = join(ROOT, 'src', 'locales');
const SCREENSHOT_DIR = join(ROOT, '..', 'docs', 'public', 'screenshots');
const FIREFOX_DIR = join(LISTING_DIR, 'firefox');
const EDGE_DIR = join(LISTING_DIR, 'edge');
const SAFARI_DIR = join(LISTING_DIR, 'safari');

/** Chrome artifact filename → `src/locales` filename. */
const ARTIFACT_LOCALE: Record<string, string> = {
  en: 'en',
  ar: 'ar',
  de: 'de',
  es: 'es',
  fr: 'fr',
  ja: 'ja',
  th: 'th',
  zh_CN: 'zh',
};

/** Chrome artifact filename → the BCP-47 code both dashboards list. */
const DASHBOARD_LOCALE: Record<string, string> = {
  en: 'en-US',
  ar: 'ar',
  de: 'de',
  es: 'es',
  fr: 'fr',
  ja: 'ja',
  th: 'th',
  zh_CN: 'zh-CN',
};

const APP_STORE_LOCALE: Record<string, string> = {
  en: 'en-US',
  ar: 'ar-SA',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
  ja: 'ja',
  th: 'th',
  zh_CN: 'zh-Hans',
};

/** Firefox Add-ons (AMO) field limits. */
const FIREFOX_NAME_MAX = 50;
const FIREFOX_SUMMARY_MAX = 250;

/** Microsoft Edge Add-ons field limits (Partner Center). */
const EDGE_NAME_MAX = 75;
const EDGE_SHORT_MAX = 132;
const EDGE_DESCRIPTION_MIN = 250;
const EDGE_DESCRIPTION_MAX = 10_000;
const EDGE_SCREENSHOT_MAX = 6;

interface CwsScreenshot {
  name: string;
  file: string;
  caption: string;
}

interface CwsListing {
  detail: string;
  screenshots: CwsScreenshot[];
}

interface LocaleTree {
  actionTitle: { tempMailAndAutofill: string };
  manifest: { extDescription: string };
}

interface StoreScreenshot {
  name: string;
  file: string;
  caption: string;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** PNG dimensions from the IHDR chunk; null when the file is missing/not a PNG. */
function pngSize(file: string): { width: number; height: number } | null {
  const path = join(SCREENSHOT_DIR, file);
  if (!existsSync(path)) return null;
  const bytes = readFileSync(path);
  if (bytes.length < 24) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function edgeScreenshotOk(width: number, height: number): boolean {
  return (width === 640 && height === 480) || (width === 1280 && height === 800);
}

function main(): void {
  const artifactCodes = readdirSync(LISTING_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replace(/\.json$/, ''))
    .sort();

  const errors: string[] = [];
  const warnings: string[] = [];
  const firefox: Array<Record<string, unknown>> = [];
  const edge: Array<Record<string, unknown>> = [];
  const safari: Array<Record<string, unknown>> = [];

  for (const code of artifactCodes) {
    const localeCode = ARTIFACT_LOCALE[code];
    const dashboardLocale = DASHBOARD_LOCALE[code];
    const appStoreLocale = APP_STORE_LOCALE[code];
    if (!localeCode || !dashboardLocale || !appStoreLocale) {
      errors.push(`${code}: no locale mapping for one or more stores`);
      continue;
    }

    const listing = readJson<CwsListing>(join(LISTING_DIR, `${code}.json`));
    const tree = readJson<LocaleTree & Record<string, unknown>>(
      join(LOCALES_DIR, `${localeCode}.json`)
    );
    const name = tree.actionTitle.tempMailAndAutofill;
    const summary = tree.manifest.extDescription;
    const screenshots: StoreScreenshot[] = listing.screenshots.map((shot) => ({
      name: shot.name,
      file: shot.file,
      caption: shot.caption,
    }));

    if (name.length > FIREFOX_NAME_MAX)
      errors.push(`${code}: Firefox name is ${name.length} chars (limit ${FIREFOX_NAME_MAX})`);
    if (summary.length > FIREFOX_SUMMARY_MAX)
      errors.push(
        `${code}: Firefox summary is ${summary.length} chars (limit ${FIREFOX_SUMMARY_MAX})`
      );

    if (name.length > EDGE_NAME_MAX)
      errors.push(`${code}: Edge name is ${name.length} chars (limit ${EDGE_NAME_MAX})`);
    if (summary.length > EDGE_SHORT_MAX)
      errors.push(
        `${code}: Edge short description is ${summary.length} chars (limit ${EDGE_SHORT_MAX})`
      );
    if (
      listing.detail.length < EDGE_DESCRIPTION_MIN ||
      listing.detail.length > EDGE_DESCRIPTION_MAX
    )
      errors.push(
        `${code}: Edge description is ${listing.detail.length} chars (allowed ${EDGE_DESCRIPTION_MIN}-${EDGE_DESCRIPTION_MAX})`
      );
    if (screenshots.length > EDGE_SCREENSHOT_MAX)
      errors.push(
        `${code}: ${screenshots.length} screenshots for Edge (maximum ${EDGE_SCREENSHOT_MAX})`
      );

    for (const shot of screenshots) {
      const size = pngSize(shot.file);
      if (!size) {
        warnings.push(`${code}: ${shot.file} is missing or not a PNG`);
        continue;
      }
      if (!edgeScreenshotOk(size.width, size.height))
        warnings.push(
          `${code}: ${shot.file} is ${size.width}x${size.height} - Edge requires 640x480 or 1280x800`
        );
      if (size.width !== 1280 || size.height !== 800)
        warnings.push(`${code}: ${shot.file} is not the 1280x800 AMO recommends`);
    }

    firefox.push({
      store: 'firefox',
      locale: dashboardLocale,
      name,
      summary,
      description: listing.detail,
      screenshots,
    });
    edge.push({
      store: 'edge',
      locale: dashboardLocale,
      name,
      shortDescription: summary,
      description: listing.detail,
      screenshots,
    });
    const safariName = lookup(tree, 'store.safariName');
    if (typeof safariName !== 'string' || !safariName.trim() || safariName.length > 30)
      errors.push(`${code}: Safari name must contain 1–30 characters`);
    const subtitle = lookup(tree, 'store.safariSubtitle');
    const keywords = lookup(tree, 'store.safariKeywords');
    if (typeof subtitle !== 'string' || !subtitle.trim() || subtitle.length > 30)
      errors.push(`${code}: Safari subtitle must contain 1–30 characters`);
    if (typeof keywords !== 'string' || !keywords.trim() || Buffer.byteLength(keywords) > 100)
      errors.push(`${code}: Safari keywords must contain 1–100 UTF-8 bytes`);
    if (listing.detail.length > 4000)
      errors.push(`${code}: Safari description exceeds 4000 characters`);
    safari.push({
      store: 'safari',
      locale: appStoreLocale,
      name: safariName,
      subtitle,
      description: listing.detail,
      keywords,
    });
  }

  if (errors.length > 0) {
    console.error('✗ cannot write store listings:');
    for (const error of errors) console.error(`  ${error}`);
    process.exit(1);
  }

  const check = process.argv.includes('--check');
  const stale: string[] = [];
  function writeListing(dir: string, locale: string, listing: Record<string, unknown>) {
    const file = join(dir, `${locale}.json`);
    const expected = `${JSON.stringify(listing, null, 2)}\n`;
    if (check) {
      if (!existsSync(file) || readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== expected)
        stale.push(file);
    } else {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, expected);
    }
  }
  for (const [index, code] of artifactCodes.entries()) {
    const dashboardLocale = DASHBOARD_LOCALE[code];
    writeListing(FIREFOX_DIR, dashboardLocale, firefox[index]);
    writeListing(EDGE_DIR, dashboardLocale, edge[index]);
    writeListing(SAFARI_DIR, APP_STORE_LOCALE[code], safari[index]);
  }

  if (stale.length) {
    console.error(
      `Stale store listing files:\n${stale.join('\n')}\nRun bun run generate-store-listings.`
    );
    process.exit(1);
  }
  console.log(
    `✓ ${check ? 'verified' : 'wrote'} ${safari.length} locale listings per store for Firefox, Edge, and Safari`
  );
  if (warnings.length > 0) {
    console.log(`\n⚠ ${warnings.length} screenshot warning(s) - fix before upload:`);
    for (const warning of new Set(warnings)) console.log(`  ${warning}`);
  }
}

main();

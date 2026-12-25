import {
  isMagicLinkActionLength,
  normalizeUrl,
} from '@/entrypoints/background/parsing/magic-link.js';
import type { Email, MagicLink } from '@/utils/types.js';
import { parseAnchors } from './html-scan.js';
import { cleanEmailDisplayText } from './message-display-text.js';
import { extractHtmlPartFromRawSource } from './mime-html.js';
import { createTextEvidenceCache } from './text-evidence-cache.js';

const cachedLabels = createTextEvidenceCache<MagicLink[]>(
  (links) => links.map((link) => ({ ...link })),
  {
    maxBytes: 16 * 1024 * 1024,
  }
);

/** Use received HTML, rather than an AI-generated or older cached display label. */
export function restoreMagicLinkLabels(email: Email, links: MagicLink[]): MagicLink[] {
  if (!links.length) return links;
  return cachedLabels(
    [email.raw_source || '', email.body_html || '', email.body || '', JSON.stringify(links)],
    () => restoreMagicLinkLabelsUncached(email, links)
  );
}

function restoreMagicLinkLabelsUncached(email: Email, links: MagicLink[]): MagicLink[] {
  const html =
    extractHtmlPartFromRawSource(email.raw_source || '') || email.body_html || email.body || '';
  const wanted = new Set(links.map((link) => link.url));
  const labels = new Map<string, string>();
  for (const anchor of parseAnchors(html)) {
    // The local parser decodes percent escapes once. AI records can retain
    // the original URL, so match either form without rewriting either link.
    const authored = normalizeUrl(anchor.href, false);
    const decoded = normalizeUrl(anchor.href);
    const matches = [authored, decoded].filter((url): url is string => !!url && wanted.has(url));
    if (!matches.length) continue;
    const label = cleanEmailDisplayText(anchor.innerHtml);
    if (!label) continue;
    const concise = isMagicLinkActionLength(label);
    for (const url of matches) {
      if (concise) {
        labels.set(url, label);
        wanted.delete(url);
      } else if (!labels.has(url)) {
        labels.set(url, label);
      }
    }
    if (!wanted.size) break;
  }
  return links.flatMap((link) => {
    const originalLabel = labels.get(link.url);
    const label = originalLabel ?? link.label;
    if (label && !isMagicLinkActionLength(label)) return [];
    return [originalLabel ? { ...link, label: originalLabel.slice(0, 80) } : link];
  });
}

/** Original visible call-to-action, never a guessed name or token-bearing URL. */
export function magicLinkActionLabel(
  link: { label?: string; url: string } | null | undefined,
  fallback: string
): string {
  if (!link) return fallback;
  const label = cleanEmailDisplayText(link.label).slice(0, 80);
  if (!label || /^https?:\/\//i.test(label)) return fallback;
  try {
    if (label.toLowerCase() === new URL(link.url).hostname.toLowerCase()) return fallback;
  } catch {
    return fallback;
  }
  return label;
}

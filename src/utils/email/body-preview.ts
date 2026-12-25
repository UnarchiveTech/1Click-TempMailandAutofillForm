/**
 * Memoized body-derived preview text for the mail list: the one-line preview
 * under a list row, and the longer preview inside the row-hover tooltip.
 *
 * Both are derived from the message body, which is attacker-controlled HTML, so
 * both mean stripping tags and collapsing whitespace across the WHOLE body. The
 * row template re-ran its strip on every render, for every visible row, twice
 * per row in the list's two variants; the hover tooltip re-ran its own on every
 * change of hovered row. A 40-row window over HTML-heavy messages rescanned
 * megabytes of body text per render, and again on each hover / selection /
 * scroll re-render, for output that cannot change while the body does not.
 *
 * So each strip runs once per (email object, body value) and is reused. The
 * `WeakMap` gives each cache its lifetime story: an entry dies with the message
 * object it describes. A body mutated in place (a lazily filled `body_html`, a
 * just-decrypted `body_plain`) is re-previewed rather than serving a stale
 * string - the same source-verification pattern as `indexedEmailText` in
 * `email-filters.ts`.
 *
 * The cache must verify against the RAW body fields, never against the stripped
 * text: producing that text IS the expensive step, so verifying with it would
 * re-strip on every call and cache only the cheaper collapse/trim that follows.
 * Comparing the raw fields is a property read plus a string identity check, so a
 * hit costs nothing measurable.
 *
 * Both preview surfaces use inert decoded text. Raw MIME HTML takes precedence
 * over damaged provider fields; scripts, styles and markup never become a preview.
 */

import { cleanEmailDisplayText } from '@/utils/email/message-display-text.js';
import {
  extractHtmlPartFromRawSource,
  extractPlainTextPartFromRawSource,
} from '@/utils/email/mime-html.js';
import type { Email } from '@/utils/types.js';
import { createTextEvidenceCache } from './text-evidence-cache.js';

/** How much of the body the row-hover tooltip shows. */
const HOVER_PREVIEW_CHARS = 400;

interface RowPreviewEntry {
  /** The raw body fields the preview was derived from, as they were read. */
  plain: string | undefined;
  html: string | undefined;
  body: string | undefined;
  raw: string | undefined;
  decoded: boolean;
  text: string;
}

const rowPreviewCache = new WeakMap<Email, RowPreviewEntry>();
// Native storage returns fresh objects; share unchanged text across those
// clones as well, with a separate byte bound including the derived preview.
const sharedPreviews = createTextEvidenceCache<string>((value) => value, {
  maxBytes: 32 * 1024 * 1024,
  resultBytes: (value) => value.length * 2,
});

/**
 * One-line decoded text, with MIME preferred and whitespace collapsed.
 */
export function emailBodyPreview(mail: Email): string {
  const plain = mail.body_plain;
  const html = mail.body_html;
  const body = mail.body;
  const raw = mail.raw_source;
  const decoded =
    !!mail.decodedTextFields?.includes(plain ? 'body_plain' : 'body') && !(!plain && html);

  const cached = rowPreviewCache.get(mail);
  if (
    cached &&
    cached.plain === plain &&
    cached.html === html &&
    cached.body === body &&
    cached.raw === raw &&
    cached.decoded === decoded
  ) {
    return cached.text;
  }

  const text = sharedPreviews(
    [plain || '', html || '', body || '', raw || '', String(decoded)],
    () => {
      const rawHtml = raw ? extractHtmlPartFromRawSource(raw) : null;
      const rawPlain = !rawHtml && raw ? extractPlainTextPartFromRawSource(raw) : null;
      return cleanEmailDisplayText(
        rawHtml || rawPlain || plain || html || body || '',
        !rawHtml && (!!rawPlain || decoded)
      );
    }
  );
  rowPreviewCache.set(mail, { plain, html, body, raw, decoded, text });
  return text;
}

/**
 * The row-hover tooltip's body text, capped at `HOVER_PREVIEW_CHARS`, or `null`
 * when the message carries no body at all (the tooltip then shows its localized
 * "no preview" line). Shares the same normalization and cache as list rows.
 */
export function emailHoverPreview(mail: Email): string | null {
  return emailBodyPreview(mail).slice(0, HOVER_PREVIEW_CHARS) || null;
}

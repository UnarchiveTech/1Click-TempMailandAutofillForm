/**
 * Shared HTML-entity decoder for parsed email content (subjects, anchor
 * text, bare URLs).
 *
 * This used to exist as three private copies (parsing/otp.ts,
 * parsing/magic-link.ts, utils/email/email-links.ts) that had already
 * drifted: the magic-link and email-links twins decoded numeric entities
 * with `String.fromCharCode`, which silently DROPS astral-plane characters
 * (any code point > 0xFFFF - e.g. `&#128512;` for 😀, common in email
 * subjects) because `fromCharCode` only accepts UTF-16 code units, and the
 * email-links copy had lost `&#x27;`. One utility ends the drift class.
 *
 * The single combined replacement pass is intentional: text created by
 * decoding `&amp;` must not be interpreted as a second entity in this call.
 */

import { decodeHTMLStrict } from 'entities/decode';

/** Semicolon-terminated HTML5 references, including multi-code-point names. */
const HTML_ENTITY_RE = /&(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);/gi;

/**
 * Decode the named and numeric HTML entities in `text`.
 * Invalid numeric code points (> 0x10FFFF, or surrogate halves) decode to
 * the empty string rather than leaking garbage or throwing.
 */
export function decodeHtmlEntities(text: string): string {
  if (!text) return '';
  return text.replace(HTML_ENTITY_RE, (entity) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('&#')) {
      const code = lower.startsWith('&#x')
        ? Number.parseInt(lower.slice(3, -1), 16)
        : Number.parseInt(lower.slice(2, -1), 10);
      if (!safeFromCodePoint(code)) return '';
    }
    return decodeHTMLStrict(entity).replace(/\u00a0/g, ' ');
  });
}

/** `String.fromCodePoint`, returning '' for anything outside Unicode. */
function safeFromCodePoint(code: number): string {
  // 0xD800-0xDFFF are surrogate halves: fromCodePoint throws on them, and
  // no well-formed document encodes a bare half.
  return Number.isInteger(code) &&
    code >= 0 &&
    code <= 0x10ffff &&
    !(code >= 0xd800 && code <= 0xdfff)
    ? String.fromCodePoint(code)
    : '';
}

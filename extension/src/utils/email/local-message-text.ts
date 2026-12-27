import { htmlToPlainText, sanitizeHtml } from './sanitize-html.js';

/** Inert text for local analysis/readers, regardless of the image preference. */
export function localMessageText(message: {
  body_plain?: string;
  body_html?: string;
  body?: string;
}): string {
  if (message.body_plain) return message.body_plain;
  const separated = (message.body_html || message.body || '').replace(
    /<(?:\/(?:p|div|li|tr|h[1-6])|br)\b[^<>]*>/gi,
    '\n'
  );
  const safe = sanitizeHtml(separated, {
    allowImages: false,
    allowStyleBlocks: false,
  });
  // Keep block boundaries so two receipt labels do not become one token.
  return htmlToPlainText(safe);
}

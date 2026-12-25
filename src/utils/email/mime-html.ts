import { decodeMimeText } from './mime-text.js';
import { createTextEvidenceCache } from './text-evidence-cache.js';

// Share decoding between previews, classification and fresh storage clones.
// Strings are immutable; account for both the raw source and decoded result.
// Unlike the classification memo the decoded part is a NEW string this cache
// owns, so a mailbox's worth of them is real retained memory: same entry bound,
// lower byte ceiling.
const decodedParts = createTextEvidenceCache<string | null>((value) => value, {
  maxBytes: 32 * 1024 * 1024,
  resultBytes: (value) => (value?.length ?? 0) * 2,
});

function cachedExtractTextPart(rawSource: string, kind: 'html' | 'plain'): string | null {
  if (!rawSource || typeof rawSource !== 'string') return null;
  return decodedParts([kind, rawSource], () => extractTextPart(rawSource, kind));
}

/** First non-attachment HTML part, with bounded nested multipart traversal.
 * The result is untrusted HTML and MUST pass through sanitizeHtml before rendering.
 * Plain text and malformed base64 return null so the provider fallback survives.
 */
export function extractHtmlPartFromRawSource(rawSource: string): string | null {
  return cachedExtractTextPart(rawSource, 'html');
}

/** First inline text/plain part, decoded; callers must escape it before HTML insertion. */
export function extractPlainTextPartFromRawSource(rawSource: string): string | null {
  return cachedExtractTextPart(rawSource, 'plain');
}

/** `<letter … >` somewhere in the text, checked in one pass. */
function hasHtmlTag(text: string): boolean {
  const open = /<[a-z]/i.exec(text);
  return open !== null && text.indexOf('>', open.index + 2) !== -1;
}

function extractTextPart(rawSource: string, kind: 'html' | 'plain'): string | null {
  if (!rawSource || typeof rawSource !== 'string') return null;
  let visited = 0;
  const visit = (source: string, depth: number): string | null => {
    if (depth > 12 || ++visited > 256) return null;
    const separator = /^[a-z0-9!#$%&'*+.^_`|~-]+:/i.test(source) ? /\r?\n\r?\n/.exec(source) : null;
    const headers = separator ? source.slice(0, separator.index).replace(/\r?\n[\t ]+/g, ' ') : '';
    const body = separator ? source.slice(separator.index + separator[0].length) : source;
    const contentType = /^content-type:\s*([^\r\n]+)/im.exec(headers)?.[1] || '';
    if (/^content-disposition:\s*attachment\b/im.test(headers)) return null;
    if (/^multipart\//i.test(contentType)) {
      const boundaryMatch = /\bboundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
      const boundary = boundaryMatch?.[1] || boundaryMatch?.[2];
      if (!boundary) return null;
      const escaped = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const delimiter = new RegExp(`^--${escaped}(--)?[\\t ]*\\r?$`, 'gm');
      let start: number | undefined;
      for (const match of body.matchAll(delimiter)) {
        if (start !== undefined) {
          const html = visit(body.slice(start, match.index).replace(/^\r?\n/, ''), depth + 1);
          if (html) return html;
        }
        if (match[1]) return null;
        start = match.index + match[0].length;
      }
      return start === undefined ? null : visit(body.slice(start).replace(/^\r?\n/, ''), depth + 1);
    }
    if (contentType && !new RegExp(`^text/${kind}(?:[;\\s]|$)`, 'i').test(contentType)) return null;
    if (!contentType && kind === 'plain' && !separator) return null;
    const decoded = decodeMimeText(body, headers)?.trim();
    return decoded && (kind === 'plain' || hasHtmlTag(decoded)) ? decoded : null;
  };
  return visit(rawSource, 0);
}

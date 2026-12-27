import { decodeHtmlEntities } from './decode-html-entities.js';
import { stripTagBlocks, stripTagSpans } from './html-scan.js';

/** Inert display text: never inserted as HTML, including entity-encoded markup. */
export function cleanEmailDisplayText(value: string | undefined, alreadyDecoded = false): string {
  const decoded = alreadyDecoded ? value || '' : decodeHtmlEntities(value || '');
  return stripTagSpans(stripTagBlocks(decoded, ['script', 'style', 'head']), ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

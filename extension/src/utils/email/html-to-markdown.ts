/**
 * Email HTML to Markdown in one linear pass. The body is attacker-controlled,
 * so no pattern here may search forward for a closing tag (see html-scan.ts).
 */
import { findTagEnd, parseAnchors, stripHtmlComments } from './html-scan.js';

const OPEN: Record<string, string> = {
  h1: '\n# ',
  h2: '\n## ',
  h3: '\n### ',
  h4: '\n#### ',
  strong: '**',
  b: '**',
  em: '*',
  i: '*',
  code: '`',
  blockquote: '\n> ',
  br: '\n',
  p: '\n',
  li: '- ',
};
const CLOSE: Record<string, string> = {
  h1: '\n',
  h2: '\n',
  h3: '\n',
  h4: '\n',
  strong: '**',
  b: '**',
  em: '*',
  i: '*',
  code: '`',
  blockquote: '\n',
  p: '\n',
  li: '\n',
};
const TAG_NAME = /^<(\/?)([a-z][a-z0-9]*)/i;
const SRC = /\ssrc="([^"]*)"/i;
const ALT = /\salt="([^"]*)"/i;

function replaceAnchors(html: string): string {
  let out = '';
  let cursor = 0;
  for (const anchor of parseAnchors(html)) {
    out += html.slice(cursor, anchor.start);
    out += anchor.hasHref
      ? `[${anchor.innerHtml}](${anchor.href})`
      : html.slice(anchor.start, anchor.end);
    cursor = anchor.end;
  }
  return out + html.slice(cursor);
}

function replaceTag(tag: string): string {
  const match = TAG_NAME.exec(tag);
  if (!match) return '';
  const [, closing, rawName] = match;
  const name = rawName.toLowerCase();
  if (name === 'img') {
    const src = SRC.exec(tag);
    return src ? `![${ALT.exec(tag)?.[1] ?? ''}](${src[1]})` : '';
  }
  return (closing ? CLOSE[name] : OPEN[name]) ?? '';
}

export function convertHtmlToMarkdown(html: string): string {
  if (!html) return '';
  const source = replaceAnchors(stripHtmlComments(html, ''));
  let text = '';
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<', cursor);
    if (start === -1) break;
    text += source.slice(cursor, start);
    if (!/[a-z/!]/i.test(source[start + 1] ?? '')) {
      text += '<';
      cursor = start + 1;
      continue;
    }
    const end = findTagEnd(source, start);
    if (end === -1) {
      cursor = start;
      break;
    }
    text += replaceTag(source.slice(start, end + 1));
    cursor = end + 1;
  }
  text += source.slice(cursor);
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

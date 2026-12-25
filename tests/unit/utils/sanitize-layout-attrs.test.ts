import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  DOMParser: dom.window.DOMParser,
  Node: dom.window.Node,
  Element: dom.window.Element,
  HTMLElement: dom.window.HTMLElement,
  NodeFilter: dom.window.NodeFilter,
});

const { initSanitize, sanitizeHtml } = await import('@/utils/email/sanitize-html.js');

describe('mail layout attributes', () => {
  test('survive sanitizing while script URLs do not', async () => {
    await initSanitize();
    const out = sanitizeHtml(
      '<table width="600" cellpadding="0" bgcolor="#fff"><tr><td colspan="2" align="center">x</td></tr></table><a href="javascript:alert(1)">y</a>'
    );
    for (const kept of [
      'width="600"',
      'cellpadding="0"',
      'bgcolor="#fff"',
      'colspan="2"',
      'align="center"',
    ])
      expect(out).toContain(kept);
    expect(out).not.toContain('javascript:');
  });
});

import { describe, expect, test } from 'bun:test';
import { convertHtmlToMarkdown } from '@/utils/email/html-to-markdown.js';

describe('convertHtmlToMarkdown', () => {
  test('converts common mail markup', () => {
    expect(
      convertHtmlToMarkdown(
        '<h1>Hi</h1><p>Your <b>code</b> &amp; <a href="https://a.test">link</a></p><ul><li>one</li></ul>'
      )
    ).toBe('# Hi\n\nYour **code** & [link](https://a.test)\n- one');
    expect(convertHtmlToMarkdown('<img src="x.png" alt="logo">')).toBe('![logo](x.png)');
    expect(convertHtmlToMarkdown('1 < 2')).toBe('1 < 2');
  });

  test('stays fast on thousands of unclosed tags', () => {
    for (const opening of ['<p>', '<strong>', '<li', '<!--', '<a href="']) {
      const started = performance.now();
      convertHtmlToMarkdown(opening.repeat(50_000));
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });
});

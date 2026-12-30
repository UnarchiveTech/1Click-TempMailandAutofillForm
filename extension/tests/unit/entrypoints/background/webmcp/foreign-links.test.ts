import { describe, expect, test } from 'bun:test';
import {
  hideForeignLinks,
  isLinkVisibleTo,
} from '@/entrypoints/background/webmcp/foreign-links.js';

const SITE = 'shop.example';

describe('links a website agent may see', () => {
  test('keeps links to the site and its subdomains', () => {
    const text = 'Open https://shop.example/a or https://accounts.shop.example/verify?t=1';
    expect(hideForeignLinks(text, SITE)).toBe(text);
  });

  test.each([
    'https://bank.example/reset?token=abc',
    'http://bank.example/reset',
    'www.bank.example/reset',
    'bank.example/reset?token=abc',
    '//bank.example/reset',
    'https://shop.example@bank.example/reset',
    'https://shop.example.bank.example/reset',
    'myapp://reset?token=abc',
  ])('hides %s', (link) => {
    const hidden = hideForeignLinks(`before ${link} after`, SITE);
    expect(hidden).toContain('[link hidden]');
    expect(hidden).not.toContain('reset');
    expect(hidden).toStartWith('before ');
    expect(hidden).toEndWith(' after');
  });

  test('hides the link inside an HTML attribute', () => {
    expect(hideForeignLinks('<a href="https://bank.example/x">go</a>', SITE)).toBe(
      '<a href="[link hidden]">go</a>'
    );
  });

  test('leaves codes, addresses and plain words alone', () => {
    const text = 'Code 123456 for user@bank.example. Visit bank.example today.';
    expect(hideForeignLinks(text, SITE)).toBe(text);
  });

  test("the extension's own calls see everything", () => {
    expect(hideForeignLinks('https://bank.example/x', null)).toBe('https://bank.example/x');
    expect(isLinkVisibleTo('https://bank.example/x', null)).toBe(true);
  });

  test('a long dotted run finishes quickly', () => {
    const started = performance.now();
    hideForeignLinks('é.'.repeat(100_000), SITE);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

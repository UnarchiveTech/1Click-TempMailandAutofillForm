import { describe, expect, test } from 'bun:test';
import { unfamiliarLinkHost } from '../../../src/utils/email/link-destination';

describe('unfamiliarLinkHost', () => {
  test('allows links back to the sender, including subdomains', () => {
    expect(
      unfamiliarLinkHost('https://github.com/verify', 'GitHub <noreply@github.com>', [])
    ).toBeNull();
    expect(
      unfamiliarLinkHost('https://app.example.com/v', 'no-reply@mail.example.com', [])
    ).toBeNull();
  });

  test('allows the brand domain behind a mail sending domain', () => {
    expect(unfamiliarLinkHost('https://acme.com/v', 'hi@acmemail.com', [])).toBeNull();
  });

  test('allows a site already signed up with this address', () => {
    expect(unfamiliarLinkHost('https://shop.test.org/v', 'a@sender.com', ['test.org'])).toBeNull();
  });

  test('reports an unrelated host', () => {
    expect(
      unfamiliarLinkHost('https://github.com.evil.example/v', 'noreply@github.com', ['gitlab.com'])
    ).toBe('github.com.evil.example');
  });

  test('keeps shared hosting tenants apart', () => {
    expect(unfamiliarLinkHost('https://bad.github.io/v', 'a@good.github.io', [])).toBe(
      'bad.github.io'
    );
  });

  test('stays quiet without a sender or a valid address', () => {
    expect(unfamiliarLinkHost('https://example.com', 'GitHub', [])).toBeNull();
    expect(unfamiliarLinkHost('not a url', 'a@example.com', [])).toBeNull();
  });
});

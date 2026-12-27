import { afterAll, expect, mock, test } from 'bun:test';

let hookAttempts = 0;
mock.module('dompurify', () => ({
  default: {
    addHook: () => {
      hookAttempts += 1;
      if (hookAttempts === 1) throw new Error('temporary initialization failure');
    },
    sanitize: (html: string) => html.replace(/ onclick="[^"]*"/g, ''),
  },
}));
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: { get: async () => ({}) },
      onChanged: { addListener: () => {} },
    },
  },
}));

afterAll(() => mock.restore());

test('failed concurrent initialization stays safe and a later attempt recovers', async () => {
  const { initSanitize, sanitizeHtml } = await import('@/utils/email/sanitize-html.js');
  const html = '<table><tr><td onclick="alert(1)">Receipt</td></tr></table>';

  expect(await Promise.all([initSanitize(), initSanitize()])).toEqual([false, false]);
  expect(hookAttempts).toBe(1);
  const fallback = sanitizeHtml(html);
  expect(fallback).toContain('Receipt');
  expect(fallback).not.toContain('<table');
  expect(fallback).not.toContain('onclick');

  expect(await Promise.all([initSanitize(), initSanitize()])).toEqual([true, true]);
  expect(hookAttempts).toBe(2);
  const recovered = sanitizeHtml(html);
  expect(recovered).toContain('<table>');
  expect(recovered).not.toContain('onclick');
  expect(await initSanitize()).toBe(true);
  expect(hookAttempts).toBe(2);
});

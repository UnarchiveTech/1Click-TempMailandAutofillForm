import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { JSDOM } from 'jsdom';

let boot: () => void;
const logs: string[] = [];
mock.module('wxt/utils/define-unlisted-script', () => ({
  defineUnlistedScript: (main: () => void) => {
    boot = main;
    return main;
  },
}));
mock.module('@/utils/content/content-logger.js', () => ({
  setContentLogging: () => {},
  logError: (...args: unknown[]) => logs.push(args.map(String).join(' ')),
  logInfo: (message: string) => logs.push(message),
}));
afterAll(() => mock.restore());
await import('@/entrypoints/webmcp-page.unlisted.js');

type Tool = {
  name: string;
  annotations: { consequentialHint?: boolean; untrustedContentHint?: boolean };
  execute: (args: Record<string, unknown>, options?: { signal: AbortSignal }) => Promise<string>;
};
let dom: JSDOM;
let tools: Map<string, Tool>;
let signals: AbortSignal[];
let sent: Array<{ requestId: string; tool: string; args: unknown }>;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  dom = new JSDOM('<!doctype html><html></html>', { url: 'https://example.test' });
  Object.defineProperties(globalThis, {
    window: { value: dom.window, configurable: true, writable: true },
    document: { value: dom.window.document, configurable: true, writable: true },
    navigator: { value: dom.window.navigator, configurable: true, writable: true },
  });
  tools = new Map();
  signals = [];
  sent = [];
  logs.length = 0;
  dom.window.postMessage = (message) => {
    sent.push(message);
  };
});
afterEach(() => {
  dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide'));
  dom.window.close();
});

function context(legacy = false, failName = '') {
  Object.defineProperty(legacy ? dom.window.navigator : dom.window.document, 'modelContext', {
    value: {
      registerTool: async (tool: Tool, options?: { signal: AbortSignal }) => {
        if (tool.name === failName) throw new Error('Registration refused');
        if (!options) throw new Error('Registration signal missing');
        if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        tools.set(tool.name, tool);
        signals.push(options.signal);
        options.signal.addEventListener('abort', () => tools.delete(tool.name), { once: true });
      },
    },
    configurable: true,
  });
}

describe('WebMCP draft registration and execution lifecycle', () => {
  for (const legacy of [false, true]) {
    test(`registers nine scoped tools with a lifetime signal (${legacy ? 'legacy navigator' : 'document'})`, async () => {
      context(legacy);
      boot();
      await settle();
      expect(tools.size).toBe(9);
      expect(signals.every((signal) => !signal.aborted)).toBe(true);
      expect(tools.get('create_temp_email')?.annotations.consequentialHint).toBe(true);
      expect(tools.get('burn_inbox')?.annotations.consequentialHint).toBe(true);
      expect(tools.get('get_email')?.annotations.untrustedContentHint).toBe(true);
      dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide'));
      expect(tools.size).toBe(0);
      dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow', { persisted: true }));
      await settle();
      expect(tools.size).toBe(9);
    });
  }
  test('ignores an unusable document object and finds a callable legacy API', async () => {
    Object.defineProperty(dom.window.document, 'modelContext', { value: {} });
    context(true);
    boot();
    await settle();
    expect(tools.size).toBe(9);
  });
  test('reports successful registrations accurately after a partial failure', async () => {
    context(false, 'get_email');
    boot();
    await settle();
    expect(tools.size).toBe(8);
    expect(logs).toContain('8/9 tools registered.');
    expect(logs.some((line) => line.includes('Failed to register tool "get_email"'))).toBe(true);
  });
  test('an already cancelled execution never reaches the page bridge', async () => {
    context();
    boot();
    await settle();
    const controller = new AbortController();
    controller.abort();
    await expect(
      tools.get('create_temp_email')?.execute({}, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(sent).toHaveLength(0);
  });
  test('execution cancellation retires the waiter and ignores a late reply', async () => {
    context();
    boot();
    await settle();
    const controller = new AbortController();
    const promise = tools
      .get('get_email')
      ?.execute({ emailId: 'one' }, { signal: controller.signal });
    expect(sent).toHaveLength(1);
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    dom.window.dispatchEvent(
      new dom.window.MessageEvent('message', {
        source: dom.window as unknown as Window,
        data: {
          channel: 'ONECLICK_WEBMCP',
          direction: 'response',
          requestId: sent[0].requestId,
          ok: true,
          result: { late: true },
        },
      })
    );
  });
  test('replies with the wrong source, channel or direction are ignored', async () => {
    context();
    boot();
    await settle();
    let result: string | undefined;
    void tools
      .get('get_active_email')
      ?.execute({})
      .then((value) => {
        result = value;
      });
    const reply = (source: unknown, data: Record<string, unknown>) => {
      dom.window.dispatchEvent(
        new dom.window.MessageEvent('message', {
          source: source as Window,
          data: {
            channel: 'ONECLICK_WEBMCP',
            direction: 'response',
            requestId: sent[0].requestId,
            ok: true,
            result: { from: 'forged' },
            ...data,
          },
        })
      );
    };
    const otherWindow = new JSDOM('').window;
    reply(otherWindow, {});
    reply(dom.window, { channel: 'OTHER' });
    reply(dom.window, { direction: 'request' });
    await settle();
    expect(result).toBeUndefined();
    reply(dom.window, { result: { from: 'bridge' } });
    await settle();
    expect(result).toBe('{"from":"bridge"}');
    otherWindow.close();
  });
  test('normal execution preserves JSON output and the same-origin bridge target', async () => {
    context();
    boot();
    await settle();
    let origin: unknown;
    dom.window.postMessage = (message, targetOrigin) => {
      sent.push(message);
      origin = targetOrigin;
    };
    const promise = tools.get('get_active_email')?.execute({});
    expect(origin).toBe('https://example.test');
    dom.window.dispatchEvent(
      new dom.window.MessageEvent('message', {
        source: dom.window as unknown as Window,
        data: {
          channel: 'ONECLICK_WEBMCP',
          direction: 'response',
          requestId: sent[0].requestId,
          ok: true,
          result: { email: 'demo@example.test' },
        },
      })
    );
    expect(await promise).toBe('{"email":"demo@example.test"}');
  });
});

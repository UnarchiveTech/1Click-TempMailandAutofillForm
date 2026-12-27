import { afterAll, describe, expect, mock, test } from 'bun:test';

let savedDomain = 'b.example';
let domainRead: (() => Promise<Record<string, string>>) | undefined;
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (keys: string | string[]) =>
          keys === 'defaultDomain_test' && domainRead
            ? domainRead()
            : { defaultDomain_test: savedDomain },
      },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  },
}));
afterAll(() => mock.restore());

await import('@/utils/i18n/i18n.js');
const { waitLocale } = await import('svelte-i18n');
await waitLocale();
const { cleanupDom, renderComponent, unmountComponent } = await import(
  '../../helpers/svelte-harness.js'
);

describe('create address preferred domain', () => {
  test('falls back after a stalled lookup and ignores its late result', async () => {
    let finish!: (result: Record<string, string>) => void;
    domainRead = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const created: unknown[][] = [];
    try {
      const { instance } = await renderComponent(
        'src/ui/blocks/dialogs/CreateAddressDialog.svelte',
        {
          open: true,
          onClose: () => {},
          onCreate: (...args: unknown[]) => created.push(args),
          providerConfig: {
            id: 'test',
            displayName: 'Test',
            multiDomain: { enabled: true, domains: ['a.example', 'b.example'] },
          },
        }
      );
      await new Promise((resolve) => setTimeout(resolve, 1650));
      const button = document.querySelector<HTMLButtonElement>(
        'button[aria-label="Create new address"]'
      );
      expect(button?.disabled).toBe(false);
      finish({ defaultDomain_test: 'b.example' });
      await new Promise((resolve) => setTimeout(resolve, 30));
      button?.click();
      expect(created).toEqual([['random', undefined, 'a.example']]);
      await unmountComponent(instance);
    } finally {
      domainRead = undefined;
      cleanupDom();
    }
  });

  test('does not wait for preferences when there is only one domain', async () => {
    domainRead = () => new Promise(() => {});
    try {
      const { instance } = await renderComponent(
        'src/ui/blocks/dialogs/CreateAddressDialog.svelte',
        {
          open: true,
          onClose: () => {},
          onCreate: () => {},
          providerConfig: {
            id: 'test',
            displayName: 'Test',
            multiDomain: { enabled: true, domains: ['a.example'] },
          },
        }
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(
        document.querySelector<HTMLButtonElement>('button[aria-label="Create new address"]')
          ?.disabled
      ).toBe(false);
      await unmountComponent(instance);
    } finally {
      domainRead = undefined;
      cleanupDom();
    }
  });
  test('waits for a pending preference before allowing creation', async () => {
    let finish!: (result: Record<string, string>) => void;
    domainRead = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const created: unknown[][] = [];
    try {
      const { instance } = await renderComponent(
        'src/ui/blocks/dialogs/CreateAddressDialog.svelte',
        {
          open: true,
          onClose: () => {},
          onCreate: (...args: unknown[]) => created.push(args),
          providerConfig: {
            id: 'test',
            displayName: 'Test',
            multiDomain: { enabled: true, domains: ['a.example', 'b.example'] },
          },
        }
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      const button = document.querySelector<HTMLButtonElement>(
        'button[aria-label="Create new address"]'
      );
      expect(button?.disabled).toBe(true);
      button?.click();
      expect(created).toEqual([]);
      finish({ defaultDomain_test: 'b.example' });
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(button?.disabled).toBe(false);
      button?.click();
      expect(created).toEqual([['random', undefined, 'b.example']]);
      await unmountComponent(instance);
    } finally {
      domainRead = undefined;
      cleanupDom();
    }
  });

  test('keeps an explicit first-domain selection when the preference arrives late', async () => {
    let finish!: (result: Record<string, string>) => void;
    domainRead = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const created: unknown[][] = [];
    try {
      const { instance } = await renderComponent(
        'src/ui/blocks/dialogs/CreateAddressDialog.svelte',
        {
          open: true,
          onClose: () => {},
          onCreate: (...args: unknown[]) => created.push(args),
          providerConfig: {
            id: 'test',
            displayName: 'Test',
            multiDomain: { enabled: true, domains: ['a.example', 'b.example'] },
          },
        }
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      window.HTMLElement.prototype.scrollIntoView = () => {};
      document.querySelector<HTMLButtonElement>('#create-domain-random')?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const option = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
        (node) => node.textContent?.includes('a.example')
      );
      expect(option).toBeDefined();
      option?.click();
      finish({ defaultDomain_test: 'b.example' });
      await new Promise((resolve) => setTimeout(resolve, 30));
      document.querySelector<HTMLButtonElement>('button[aria-label="Create new address"]')?.click();
      expect(created).toEqual([['random', undefined, 'a.example']]);
      await unmountComponent(instance);
    } finally {
      domainRead = undefined;
      cleanupDom();
    }
  });
  for (const [saved, expected] of [
    ['b.example', 'b.example'],
    ['missing.example', 'a.example'],
  ]) {
    test(`uses ${expected} when the saved domain is ${saved}`, async () => {
      savedDomain = saved;
      const created: unknown[][] = [];
      const { instance } = await renderComponent(
        'src/ui/blocks/dialogs/CreateAddressDialog.svelte',
        {
          open: true,
          onClose: () => {},
          onCreate: (...args: unknown[]) => created.push(args),
          providerConfig: {
            id: 'test',
            displayName: 'Test',
            customEmail: { supported: true },
            multiDomain: { enabled: true, domains: ['a.example', 'b.example'] },
          },
        }
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      const button = document.querySelector<HTMLButtonElement>(
        'button[aria-label="Create new address"]'
      );
      expect(button).not.toBeNull();
      button?.click();
      expect(created).toEqual([['random', undefined, expected]]);
      await unmountComponent(instance);
      cleanupDom();
    });
  }
});

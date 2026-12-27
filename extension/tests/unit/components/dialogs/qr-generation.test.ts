import { afterAll, afterEach, describe, expect, mock, test } from 'bun:test';
import { writable } from 'svelte/store';

afterAll(() => {
  mock.restore();
});
mock.module('wxt/browser', () => ({
  browser: {
    runtime: { id: 'test-extension' },
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  },
}));
type Request = { email: string; resolve: () => void; reject: (error: Error) => void };
const requests: Request[] = [];
const qrOptions: unknown[] = [];
const reservedBit = new Uint8Array(29 * 29);
mock.module('qrcode', () => ({
  create: () => ({ version: 3, modules: { size: 29, reservedBit } }),
  toCanvas: (canvas: HTMLCanvasElement, email: string, options: unknown) => {
    qrOptions.push(options);
    canvas.dataset.qrEmail = email;
    return new Promise<void>((resolve, reject) => {
      requests.push({ email, resolve, reject });
    });
  },
}));

await import('@/utils/i18n/i18n.js');
const { waitLocale } = await import('svelte-i18n');
await waitLocale();
const { setupDom, renderComponent, unmountComponent, cleanupDom } = await import(
  '../../helpers/svelte-harness.js'
);
setupDom();
const drawn: string[] = [];
const placements: { logo: boolean; x: number; y: number; width?: number; height?: number }[] = [];
const cleared: { x: number; y: number; width: number; height: number }[] = [];
const logoSources: string[] = [];
const originalImage = globalThis.Image;
class TestImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    logoSources.push(value);
    queueMicrotask(() => this.onload?.());
  }
}
globalThis.Image = TestImage as unknown as typeof Image;
const canvasPrototype = Object.getPrototypeOf(document.createElement('canvas'));
const originalContext = Object.getOwnPropertyDescriptor(canvasPrototype, 'getContext');
Object.defineProperty(canvasPrototype, 'getContext', {
  configurable: true,
  value: () => ({
    clearRect: (x: number, y: number, width: number, height: number) => {
      cleared.push({ x, y, width, height });
    },
    drawImage: (
      canvas: HTMLCanvasElement,
      x: number,
      y: number,
      width?: number,
      height?: number
    ) => {
      placements.push({ logo: !canvas.dataset?.qrEmail, x, y, width, height });
      if (canvas.dataset?.qrEmail) drawn.push(canvas.dataset.qrEmail);
    },
  }),
});
afterAll(() => {
  globalThis.Image = originalImage;
  if (originalContext) Object.defineProperty(canvasPrototype, 'getContext', originalContext);
});

let mounted: unknown;
afterEach(async () => {
  if (mounted) await unmountComponent(mounted);
  mounted = undefined;
  requests.length = 0;
  qrOptions.length = 0;
  logoSources.length = 0;
  drawn.length = 0;
  placements.length = 0;
  cleared.length = 0;
  reservedBit.fill(0);
  document.documentElement.style.removeProperty('--md-primary');
  document.documentElement.style.removeProperty('--md-surface');
  cleanupDom();
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const buttons = () =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>('#button-qr-download, #button-qr-copy-image')
  );
async function open() {
  const scenario = writable({ open: true, email: 'first@example.test' });
  const download = mock(() => {});
  const copy = mock(() => {});
  const component = await renderComponent('tests/unit/fixtures/qr-generation-harness.svelte', {
    scenario,
    onDownload: download,
    onCopyImage: copy,
  });
  mounted = component.instance;
  await settle();
  return { scenario, download, copy };
}

describe('QR export readiness and generation ownership', () => {
  test('export is disabled until the current QR succeeds', async () => {
    document.documentElement.style.setProperty('--md-primary', '#123456');
    document.documentElement.style.setProperty('--md-surface', '#eef0e0');
    const { download, copy } = await open();
    expect(requests).toHaveLength(1);
    expect(buttons()).toHaveLength(2);
    expect(buttons().every((button) => button.disabled)).toBe(true);
    buttons().forEach((button) => {
      button.click();
    });
    expect(download).not.toHaveBeenCalled();
    requests[0]?.resolve();
    await settle();
    expect(buttons().every((button) => !button.disabled)).toBe(true);
    expect(qrOptions[0]).toMatchObject({
      errorCorrectionLevel: 'H',
      margin: 4,
      color: { dark: '#123456', light: '#00000000' },
    });
    expect(decodeURIComponent(logoSources[0] ?? '')).toContain('viewBox="0 0 900 900"');
    expect(decodeURIComponent(logoSources[0] ?? '')).toContain('stroke-width: 12');
    expect(placements).toHaveLength(2);
    expect(placements[0]?.logo).toBe(true);
    expect(placements[1]?.logo).toBe(false);
    expect(cleared).toHaveLength(1);
    expect(cleared[0]).toEqual({ x: 120, y: 120, width: 56, height: 56 });
    expect(placements[0]?.x).toBeGreaterThan(cleared[0]?.x ?? 0);
    expect(placements[0]?.y).toBeGreaterThan(cleared[0]?.y ?? 0);
    expect((placements[0]?.x ?? 0) + (placements[0]?.width ?? 0)).toBeLessThan(
      (cleared[0]?.x ?? 0) + (cleared[0]?.width ?? 0)
    );
    expect((placements[0]?.y ?? 0) + (placements[0]?.height ?? 0)).toBeLessThan(
      (cleared[0]?.y ?? 0) + (cleared[0]?.height ?? 0)
    );
    buttons().forEach((button) => {
      button.click();
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(copy).toHaveBeenCalledTimes(1);
  });

  test('leaves a symbol intact when the logo pocket would cover a reserved module', async () => {
    reservedBit[14 * 29 + 14] = 1;
    await open();
    requests[0]?.resolve();
    await settle();
    expect(cleared).toEqual([]);
    expect(logoSources).toEqual([]);
    expect(drawn).toEqual(['first@example.test']);
    expect(buttons().every((button) => !button.disabled)).toBe(true);
  });

  test('failed generation shows an error and cannot export a blank canvas', async () => {
    const { download, copy } = await open();
    requests[0]?.reject(new Error('encoder failure'));
    await settle();
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(buttons().every((button) => button.disabled)).toBe(true);
    buttons().forEach((button) => {
      button.click();
    });
    expect(download).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    expect(drawn).toEqual([]);
  });

  test('a slower old address cannot overwrite a newer successful QR', async () => {
    const { scenario } = await open();
    scenario.set({ open: true, email: 'second@example.test' });
    await settle();
    expect(requests).toHaveLength(2);
    requests[1]?.resolve();
    await settle();
    requests[0]?.resolve();
    await settle();
    expect(drawn).toEqual(['second@example.test']);
    expect(buttons().every((button) => !button.disabled)).toBe(true);
  });

  test('closing invalidates pending rendering', async () => {
    const { scenario } = await open();
    scenario.update((value) => ({ ...value, open: false }));
    await settle();
    requests[0]?.resolve();
    await settle();
    expect(drawn).toEqual([]);
  });
});

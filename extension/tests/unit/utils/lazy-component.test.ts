import { expect, spyOn, test } from 'bun:test';
import { createLazyComponentState } from '@/utils/ui/lazy-component.js';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('unused views never import; first repeated reads share one in-flight load', async () => {
  let loads = 0;
  let resolve!: (value: { default: string }) => void;
  const backing = { component: null as string | null, failed: false };
  const view = createLazyComponentState(() => {
    loads++;
    return new Promise<{ default: string }>((done) => {
      resolve = done;
    });
  }, backing);
  await flush();
  expect(loads).toBe(0);
  expect(view.resolved).toBe(false);
  await flush();
  expect(loads).toBe(0);
  expect(view.component).toBeNull();
  expect(view.component).toBeNull();
  expect(view.failed).toBe(false);
  await flush();
  expect(loads).toBe(1);
  resolve({ default: 'ready' });
  await flush();
  expect(view.component).toBe('ready');
  expect(view.resolved).toBe(true);
  expect(view.failed).toBe(false);
  expect(loads).toBe(1);
});

test('failed-only consumption starts loading and exposes asynchronous rejection once', async () => {
  const error = new Error('fixture missing chunk');
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  let loads = 0;
  try {
    const view = createLazyComponentState<string>(
      async () => {
        loads++;
        throw error;
      },
      { component: null, failed: false }
    );
    expect(view.failed).toBe(false);
    await flush();
    expect(view.failed).toBe(true);
    expect(view.component).toBeNull();
    await flush();
    expect(loads).toBe(1);
    expect(logged).toHaveBeenCalledWith('[lazy-view] failed to load view chunk:', error);
  } finally {
    logged.mockRestore();
  }
});

test('synchronous loader errors become failure state without throwing from a render read', async () => {
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const view = createLazyComponentState<string>(
      () => {
        throw new Error('sync fixture');
      },
      { component: null, failed: false }
    );
    expect(view.component).toBeNull();
    expect(view.failed).toBe(false);
    await flush();
    expect(view.failed).toBe(true);
  } finally {
    logged.mockRestore();
  }
});

test('accessors keep reading the backing object instead of capturing an initial snapshot', async () => {
  let reads = 0;
  let current: string | null = null;
  const backing = {
    get component() {
      reads++;
      return current;
    },
    set component(value: string | null) {
      current = value;
    },
    failed: false,
  };
  const view = createLazyComponentState(async () => ({ default: 'loaded' }), backing);
  expect(view.component).toBeNull();
  backing.component = 'external update';
  expect(view.component).toBe('external update');
  expect(reads).toBe(2);
  await flush();
  expect(view.component).toBe('loaded');
});

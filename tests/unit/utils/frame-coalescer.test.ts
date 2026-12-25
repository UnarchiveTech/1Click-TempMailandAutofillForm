import { expect, test } from 'bun:test';
import { createFrameCoalescer } from '@/utils/ui/frame-coalescer.js';

test('coalesces resize, font and state requests while preserving a settling frame', () => {
  const originalRequest = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  const frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let calls = 0;
  globalThis.requestAnimationFrame = (callback) => {
    frames.set(++nextId, callback);
    return nextId;
  };
  globalThis.cancelAnimationFrame = (id) => {
    frames.delete(id);
  };
  const flush = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const callback of pending) callback(0);
  };
  try {
    const layout = createFrameCoalescer(() => {
      calls++;
    });
    layout.schedule();
    layout.scheduleSettled();
    layout.schedule();
    expect(frames.size).toBe(1);
    flush();
    expect(calls).toBe(1);
    expect(frames.size).toBe(1);
    flush();
    expect(calls).toBe(2);
    expect(frames.size).toBe(0);
    layout.scheduleSettled();
    layout.dispose();
    flush();
    layout.schedule();
    expect(calls).toBe(2);
    expect(frames.size).toBe(0);
  } finally {
    globalThis.requestAnimationFrame = originalRequest;
    globalThis.cancelAnimationFrame = originalCancel;
  }
});

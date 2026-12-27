import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { observeDocumentMutations } from '@/entrypoints/content/dom/document-mutations';

const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>');
const { window } = dom;

/** Count every observer the hub constructs (it creates one lazily per config). */
let constructed = 0;
class CountingObserver extends window.MutationObserver {
  constructor(callback: MutationCallback) {
    super(callback);
    constructed += 1;
  }
}

const globals = globalThis as unknown as {
  document?: Document;
  MutationObserver?: typeof MutationObserver;
};
globals.document = window.document as unknown as Document;
globals.MutationObserver = CountingObserver as unknown as typeof MutationObserver;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function childListBatches(sink: MutationRecord[][]): number {
  return sink.filter((records) => records.some((record) => record.type === 'childList')).length;
}

function appendRow(): void {
  window.document.getElementById('app')?.appendChild(window.document.createElement('p'));
}

beforeEach(async () => {
  // A previous test may have left a subscriber behind; drain the document so a
  // queued record cannot be delivered into the next test's sink.
  await flush();
  constructed = 0;
});

afterAll(() => dom.window.close());

describe('shared document mutation observer', () => {
  test('delivers one batch per subscriber through a single observer', async () => {
    const first: MutationRecord[][] = [];
    const second: MutationRecord[][] = [];
    const stopFirst = observeDocumentMutations((records) => first.push(records));
    const stopSecond = observeDocumentMutations((records) => second.push(records));

    appendRow();
    await flush();

    expect(childListBatches(first)).toBe(1);
    expect(childListBatches(second)).toBe(1);
    stopFirst();
    stopSecond();
  });

  test('stops delivering to a subscriber that unsubscribed', async () => {
    const stopped: MutationRecord[][] = [];
    const live: MutationRecord[][] = [];
    const stopFirst = observeDocumentMutations((records) => stopped.push(records));
    const stopSecond = observeDocumentMutations((records) => live.push(records));
    stopFirst();

    appendRow();
    await flush();

    expect(childListBatches(stopped)).toBe(0);
    expect(childListBatches(live)).toBe(1);
    stopSecond();
  });

  test('constructs no observer while nothing is subscribed', async () => {
    expect(constructed).toBe(0);
    appendRow();
    await flush();
    expect(constructed).toBe(0);
  });

  test('recreates the observer only when the watched attribute set changes', async () => {
    const recordsSeen: MutationRecord[][] = [];
    const stopChildListOnly = observeDocumentMutations((records) => recordsSeen.push(records));
    expect(constructed).toBe(1);

    // Same options: the existing observer serves the second subscriber.
    const stopSecond = observeDocumentMutations((records) => recordsSeen.push(records));
    expect(constructed).toBe(1);

    // A subscriber that wants attributes needs the attribute filter.
    const stopWithAttributes = observeDocumentMutations((records) => recordsSeen.push(records), {
      attributes: true,
    });
    expect(constructed).toBe(2);

    const input = window.document.createElement('input');
    window.document.getElementById('app')?.appendChild(input);
    input.setAttribute('style', 'display:none');
    await flush();
    // Attribute records only reach a subscriber once the filter is on, and every
    // subscriber receives the same batch.
    expect(recordsSeen.some((batch) => batch.some((rule) => rule.type === 'attributes'))).toBe(
      true
    );

    stopChildListOnly();
    stopSecond();
    stopWithAttributes();
  });
});

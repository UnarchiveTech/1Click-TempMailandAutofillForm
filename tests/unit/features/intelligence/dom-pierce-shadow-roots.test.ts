import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import {
  collectFormsDeep,
  collectInputsDeep,
  queryAllDeep,
} from '@/features/intelligence/dom-pierce.js';
import { forEachElement } from '@/utils/dom/element-walk.js';

let dom: JSDOM;
let doc: Document;

beforeAll(() => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://example.com/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  for (const key of [
    'window',
    'document',
    'Element',
    'Document',
    'ShadowRoot',
    'Node',
    'HTMLFormElement',
    'HTMLInputElement',
    'HTMLSelectElement',
    'HTMLTextAreaElement',
  ] as const) {
    Object.defineProperty(globalThis, key, {
      value: window[key],
      configurable: true,
      writable: true,
    });
  }
  doc = window.document as unknown as Document;
});

afterAll(() => {
  dom.window.close();
});

function label(element: Element): string {
  return element.id
    ? `${element.tagName.toLowerCase()}#${element.id}`
    : element.tagName.toLowerCase();
}

/**
 * A page with two top-level shadow hosts, one of them nesting a second open
 * shadow root, so discovery has to follow depth and document order:
 * light DOM -> host-a -> host-a/nested -> host-b -> host-b/leaf.
 */
function buildShadowPage(): void {
  doc.body.innerHTML = `
    <form id="light-form"><input id="light-email" type="email"></form>
    <div id="host-a"></div>
    <form id="later-form"><input id="later-input" type="text"></form>
    <div id="host-b"></div>
  `;
  const rootA = (doc.getElementById('host-a') as Element).attachShadow({ mode: 'open' });
  rootA.innerHTML = `
    <form id="form-a"><input id="input-a" type="email"></form>
    <input id="ignored-hidden" type="hidden">
    <input id="ignored-submit" type="submit">
    <div id="nested-host"></div>
  `;
  (rootA.querySelector('#nested-host') as Element).attachShadow({ mode: 'open' }).innerHTML = `
    <form id="form-nested"><textarea id="input-nested"></textarea></form>
  `;
  const rootB = (doc.getElementById('host-b') as Element).attachShadow({ mode: 'open' });
  rootB.innerHTML =
    '<form id="form-b"><select id="input-b"></select></form><div id="leaf-host"></div>';
  (rootB.querySelector('#leaf-host') as Element).attachShadow({ mode: 'open' }).innerHTML =
    '<input id="input-leaf" type="text">';
}

beforeEach(() => {
  buildShadowPage();
});

describe('forEachElement pointer walk', () => {
  test('visits the same elements, in the same order, as querySelectorAll("*")', () => {
    const visited: string[] = [];
    forEachElement(doc, (element) => visited.push(label(element)));
    expect(visited).toEqual(Array.from(doc.querySelectorAll('*')).map(label));
  });

  test('skips the root element itself and stops at its boundary', () => {
    const host = doc.getElementById('host-a') as Element;
    const visited: string[] = [];
    forEachElement(host, (element) => visited.push(label(element)));
    expect(visited).toEqual(Array.from(host.querySelectorAll('*')).map(label));
    expect(visited).not.toContain('div#host-a');
    // A shadow root is enumerated like any other parent node, never entered.
    const shadow = host.shadowRoot as ShadowRoot;
    const shadowVisited: string[] = [];
    forEachElement(shadow, (element) => shadowVisited.push(label(element)));
    expect(shadowVisited).toEqual(Array.from(shadow.querySelectorAll('*')).map(label));
  });
});

describe('shadow-root discovery in the deep collectors', () => {
  test('queryAllDeep reaches every open shadow root in document order', () => {
    expect(
      queryAllDeep(doc, 'input:not([type="hidden"]):not([type="submit"]), select, textarea').map(
        label
      )
    ).toEqual([
      'input#light-email',
      'input#later-input',
      'input#input-a',
      'textarea#input-nested',
      'select#input-b',
      'input#input-leaf',
    ]);
  });

  test('collectFormsDeep finds forms from the light DOM and nested open shadows', () => {
    const forms = collectFormsDeep(doc);
    expect(forms.map(label)).toEqual([
      'form#light-form',
      'form#later-form',
      'form#form-a',
      'form#form-nested',
      'form#form-b',
    ]);
    expect(new Set(forms).size).toBe(forms.length);
  });

  test('collectInputsDeep finds every fillable field in nested shadows and filters excluded types', () => {
    const inputs = collectInputsDeep(doc);
    expect(inputs.map(label)).toEqual([
      'input#light-email',
      'input#later-input',
      'input#input-a',
      'textarea#input-nested',
      'select#input-b',
      'input#input-leaf',
    ]);
    expect(inputs.map(label)).not.toContain('input#ignored-hidden');
    expect(inputs.map(label)).not.toContain('input#ignored-submit');
    expect(new Set(inputs).size).toBe(inputs.length);
  });

  test('an element root keeps the collectors inside its own subtree', () => {
    const host = doc.getElementById('host-a') as Element;
    // Root itself is not queried, and its own shadow root is not entered.
    expect(queryAllDeep(host, 'form')).toEqual([]);
    expect(collectInputsDeep(doc.getElementById('later-form') as Element).map(label)).toEqual([
      'input#later-input',
    ]);
  });
});

import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import {
  isFormSurfaceAttributeChange,
  nodeHasFormSurface,
  nodeHasFormSurfaceShallow,
} from '@/entrypoints/content/content-frame-gate';

const dom = new JSDOM('<!doctype html><body></body>');
const doc = dom.window.document;
beforeEach(() => {
  doc.body.replaceChildren();
});
afterAll(() => dom.window.close());

describe('form surface mutation detection', () => {
  test('recognizes directly inserted fields, not only their wrappers', () => {
    for (const tag of ['form', 'input', 'select', 'textarea']) {
      expect(nodeHasFormSurface(doc.createElement(tag))).toBe(true);
    }
    expect(nodeHasFormSurface(doc.createTextNode('Sign in'))).toBe(false);
    expect(nodeHasFormSurface(doc.createElement('p'))).toBe(false);
  });
  test('recognizes a newly inserted host whose form is already in an open shadow', () => {
    const host = doc.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML = '<form><input type="password"></form>';
    expect(nodeHasFormSurface(host)).toBe(true);
  });
  test('the added-node probe answers for the node and its own shadow, not nested hosts', () => {
    for (const tag of ['form', 'input', 'select', 'textarea']) {
      expect(nodeHasFormSurfaceShallow(doc.createElement(tag))).toBe(true);
    }
    expect(nodeHasFormSurfaceShallow(doc.createTextNode('Sign in'))).toBe(false);
    const wrapper = doc.createElement('div');
    wrapper.innerHTML = '<label><input type="email"></label>';
    expect(nodeHasFormSurfaceShallow(wrapper)).toBe(true);
    const host = doc.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML = '<form><input type="password"></form>';
    expect(nodeHasFormSurfaceShallow(host)).toBe(true);
    const injected = doc.createElement('div');
    injected.setAttribute('data-oneclick-injected', '');
    injected.innerHTML = '<input type="text">';
    expect(nodeHasFormSurfaceShallow(injected)).toBe(false);
    // A host two shadow levels down is the scheduled scan's job, not this probe's.
    const outer = doc.createElement('div');
    const inner = doc.createElement('div');
    inner.attachShadow({ mode: 'open' }).innerHTML = '<form><input type="password"></form>';
    outer.appendChild(inner);
    expect(nodeHasFormSurfaceShallow(outer)).toBe(false);
    expect(nodeHasFormSurface(outer)).toBe(true);
  });
  test('ignores extension-owned UI', () => {
    const injected = doc.createElement('div');
    injected.setAttribute('data-oneclick-injected', '');
    injected.innerHTML = '<input type="text">';
    expect(nodeHasFormSurface(injected)).toBe(false);
  });
  test('reacts to visibility changes but not field icon padding or positioning', () => {
    const input = doc.createElement('input');
    const change = (oldValue: string, css: string) => {
      input.style.cssText = css;
      return isFormSurfaceAttributeChange({
        type: 'attributes',
        target: input,
        attributeName: 'style',
        oldValue,
      });
    };
    expect(change('', 'padding-inline-end:28px')).toBe(false);
    expect(change('top:10px', 'top:20px')).toBe(false);
    expect(change('display:none', 'display:block')).toBe(true);
    expect(change('visibility:hidden', 'visibility:visible')).toBe(true);
    expect(change('opacity:0', 'opacity:1')).toBe(true);
  });
  test('an attribute record never walks the subtree for a surface', () => {
    const wrapper = doc.createElement('div');
    wrapper.innerHTML = '<form><input type="password"></form>';
    // A newly ARRIVING wrapper still reports the surface it carries (childList).
    expect(nodeHasFormSurface(wrapper)).toBe(true);
    // An attribute change on it cannot add nodes, so it is not a surface change:
    // the subtree question is unchanged by the record and cost a deep walk.
    expect(
      isFormSurfaceAttributeChange({
        type: 'attributes',
        target: wrapper,
        attributeName: 'style',
        oldValue: 'display:none',
      })
    ).toBe(false);
    expect(
      isFormSurfaceAttributeChange({
        type: 'attributes',
        target: wrapper,
        attributeName: 'class',
        oldValue: '',
      })
    ).toBe(false);
  });
  test('reuses one scratch element without carrying the previous record over', () => {
    const input = doc.createElement('input');
    const change = (oldValue: string, css: string) => {
      input.style.cssText = css;
      return isFormSurfaceAttributeChange({
        type: 'attributes',
        target: input,
        attributeName: 'style',
        oldValue,
      });
    };
    expect(change('display:none', 'display:block')).toBe(true);
    // The re-used declaration must not still hold the previous oldValue.
    expect(change('', 'padding-inline-end:28px')).toBe(false);
    expect(change('display:none', 'display:block')).toBe(true);
  });
  test('reacts to hidden, disabled and class changes on a form surface', () => {
    const form = doc.createElement('form');
    for (const attributeName of ['hidden', 'disabled', 'class'])
      expect(
        isFormSurfaceAttributeChange({
          type: 'attributes',
          target: form,
          attributeName,
          oldValue: '',
        })
      ).toBe(true);
  });
});

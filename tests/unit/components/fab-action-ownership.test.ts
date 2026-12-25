import { expect, test } from 'bun:test';
import { get } from 'svelte/store';
import {
  activeFabActionStore,
  clearActiveFabAction,
  setActiveFabAction,
} from '@/ui/components/composites/fab-action-store.js';

test('outgoing view cleanup cannot erase the incoming rule action', () => {
  const outgoing = { kind: 'ghost' as const, onclick: () => {} };
  const incoming = {
    kind: 'createAddress' as const,
    labelKey: 'automation.ruleAdd',
    onclick: () => {},
  };
  setActiveFabAction(outgoing);
  setActiveFabAction(incoming);
  clearActiveFabAction(outgoing);
  expect(get(activeFabActionStore)).toBe(incoming);
  clearActiveFabAction(incoming);
  expect(get(activeFabActionStore)).toBeNull();
});

test('a late crossfade publisher restores the surviving incoming action', () => {
  const incoming = {
    kind: 'createAddress' as const,
    labelKey: 'automation.ruleAdd',
    onclick: () => {},
  };
  const transient = { ...incoming };
  setActiveFabAction(incoming);
  setActiveFabAction(transient);
  clearActiveFabAction(transient);
  expect(get(activeFabActionStore)).toBe(incoming);
  clearActiveFabAction(incoming);
  expect(get(activeFabActionStore)).toBeNull();
});

import { describe, expect, test } from 'bun:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

describe('patched deepmerge entry points', () => {
  for (const entry of ['deepmerge', 'deepmerge/dist/umd.js']) {
    test(`${entry} rejects prototype keys in targets and sources`, () => {
      const merge = require(entry) as (target: object, source: object) => Record<string, unknown>;
      const hostile = JSON.parse('{"__proto__":{"polluted":true},"safe":{"a":1}}');
      const empty = Object.create(null) as object;
      for (const result of [
        merge(hostile, {}),
        merge(empty, hostile),
        merge({}, { nested: hostile }),
      ]) {
        const value = (result.nested ?? result) as Record<string, unknown>;
        expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
        expect(Object.getOwnPropertyDescriptor(value, '__proto__')).toBeUndefined();
        expect(value.safe).toEqual({ a: 1 });
        expect(value.polluted).toBeUndefined();
      }
    });
  }
});

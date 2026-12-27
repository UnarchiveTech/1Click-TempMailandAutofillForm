import { expect, test } from 'bun:test';
import { nativeWorkerArgs } from '../../../../scripts/e2e/e2e-native-workers';

test('enables parallel workers only for reviewed native test files', () => {
  const safe = ['tests/e2e/strip-dock.e2e.ts', 'tests/e2e/mailbox-search-screen.e2e.ts'];
  expect(nativeWorkerArgs('extension-chrome', safe, '2')).toEqual(['--workers=2']);
  expect(nativeWorkerArgs('extension-chrome', ['tests/e2e/otp-auto-copy.e2e.ts'], '1')).toEqual([
    '--workers=1',
  ]);
  expect(() =>
    nativeWorkerArgs('extension-chrome', ['tests/e2e/otp-auto-copy.e2e.ts'], '2')
  ).toThrow('shared OS resources');
  expect(() => nativeWorkerArgs('extension-chrome', safe, '0')).toThrow('integer');
  expect(nativeWorkerArgs('mirror-firefox', safe, '2')).toEqual([]);
  expect(
    nativeWorkerArgs('extension-chrome', ['tests/e2e/otp-auto-copy.e2e.ts'], '2', true)
  ).toEqual(['--workers=2']);
});

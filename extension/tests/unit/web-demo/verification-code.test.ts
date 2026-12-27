import { expect, test } from 'bun:test';
import {
  generateVerificationCode,
  matchesVerificationCode,
  signVerificationCode,
} from '../../../../demo/server/verification-code.js';

const secret = 'test-only-verification-secret-32-bytes';

test('verification MAC is bound to both the code and its challenge', async () => {
  const signature = await signVerificationCode(secret, 'challenge-a', '012345');
  expect(await matchesVerificationCode(secret, 'challenge-a', '012345', signature)).toBe(true);
  expect(await matchesVerificationCode(secret, 'challenge-a', '012346', signature)).toBe(false);
  expect(await matchesVerificationCode(secret, 'challenge-b', '012345', signature)).toBe(false);
  expect(await matchesVerificationCode(secret, 'challenge-a', '<invalid>', signature)).toBe(false);
});

test('generated codes are six digits and weak signing secrets are rejected', async () => {
  expect(generateVerificationCode()).toMatch(/^\d{6}$/);
  await expect(signVerificationCode('weak', 'challenge', '123456')).rejects.toThrow();
});

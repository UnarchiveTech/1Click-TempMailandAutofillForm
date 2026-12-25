/** Cryptographic primitives for server-owned demo verification challenges. */
const encoder = new TextEncoder();
const MAX_RANDOM = 4_294_000_000; // Multiple of 1,000,000 below 2^32.

/** Produce an unbiased six-digit code, including codes beginning with zero. */
export function generateVerificationCode(): string {
  const sample = new Uint32Array(1);
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= MAX_RANDOM);
  return String(sample[0] % 1_000_000).padStart(6, '0');
}

async function keyFor(secret: string): Promise<CryptoKey> {
  if (encoder.encode(secret).length < 32) throw new Error('invalid-verification-secret');
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function challengeBytes(challengeId: string, code: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(JSON.stringify([challengeId, code]));
}

/** Store only the MAC; the code itself is delivered solely by email. */
export async function signVerificationCode(
  secret: string,
  challengeId: string,
  code: string
): Promise<Uint8Array<ArrayBuffer>> {
  if (!challengeId || !/^\d{6}$/.test(code)) throw new Error('invalid-verification-challenge');
  const signature = await crypto.subtle.sign(
    'HMAC',
    await keyFor(secret),
    challengeBytes(challengeId, code)
  );
  return new Uint8Array(signature);
}

/** The caller must separately enforce expiry, attempt limits, and one-time use atomically. */
export async function matchesVerificationCode(
  secret: string,
  challengeId: string,
  code: string,
  signature: Uint8Array<ArrayBuffer>
): Promise<boolean> {
  if (!challengeId || !/^\d{6}$/.test(code)) return false;
  return crypto.subtle.verify(
    'HMAC',
    await keyFor(secret),
    signature,
    challengeBytes(challengeId, code)
  );
}

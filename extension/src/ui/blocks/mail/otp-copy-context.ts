import { getContext, setContext } from 'svelte';
import type { Email } from '@/utils/types.js';

const OTP_COPY = Symbol('otp-copy');
type OtpCopied = (email: Email, address: string) => Promise<void>;

export function provideOtpCopied(handler: OtpCopied) {
  setContext(OTP_COPY, handler);
}

export async function completeCopiedOtp(email: Email, address: string) {
  const { completeMailboxVerification } = await import('@/features/address/mailbox-rules.js');
  return completeMailboxVerification(email, address, 'otp.copied');
}

export function useOtpCopied(): OtpCopied {
  return (
    getContext<OtpCopied | undefined>(OTP_COPY) ??
    (async (email, address) => {
      await completeCopiedOtp(email, address);
    })
  );
}

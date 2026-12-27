import { readAutomationStorage } from '@/features/automation/rule-storage.js';
/**
 * Local site memory - outcomes & profiles without becoming a password vault.
 * Passwords stay only in encrypted loginInfo; this stores routing metadata.
 */

import { isFeatureEnabled } from '@/features/settings/feature-mode.js';

import { LOCKS, withLock } from '@/utils/mutex.js';
import { uniqueFieldKinds } from './form-score.js';
import { rememberIdentityForDomain } from './identity-router.js';
import { recordAddressAutofill } from './inbox-lifecycle.js';
import {
  getSiteProfile,
  normalizeDomain,
  saveSiteProfileUnlockedForLockedCaller,
} from './storage.js';
import type { FormFieldKind, FormScore, SiteProfile } from './types.js';

export async function recordAutofillOutcome(opts: {
  domain: string;
  success: boolean;
  identityId?: string | null;
  addressId?: string | null;
  email?: string | null;
  formScore?: FormScore | null;
  policyUrls?: string[];
  usedReplay?: boolean;
}): Promise<void> {
  const domain = normalizeDomain(opts.domain);
  if (!domain) return;

  await withLock(LOCKS.SITE_PROFILES, async () => {
    const prev = (await getSiteProfile(domain)) || {
      domain,
      successCount: 0,
      failureCount: 0,
      fieldKindsSeen: [] as FormFieldKind[],
      preferredMode: 'auto' as const,
      updatedAt: Date.now(),
    };

    const kinds = opts.formScore ? uniqueFieldKinds(opts.formScore) : prev.fieldKindsSeen;
    const next: SiteProfile = {
      ...prev,
      domain,
      lastIdentityId: opts.identityId || prev.lastIdentityId,
      lastAddressId: opts.addressId || prev.lastAddressId,
      lastEmail: opts.email || prev.lastEmail,
      successCount: prev.successCount + (opts.success ? 1 : 0),
      failureCount: prev.failureCount + (opts.success ? 0 : 1),
      fieldKindsSeen: [...new Set([...prev.fieldKindsSeen, ...kinds])],
      preferredMode: opts.usedReplay
        ? 'replay'
        : opts.success
          ? prev.preferredMode === 'replay'
            ? 'replay'
            : 'auto'
          : prev.preferredMode,
      policyUrls: opts.policyUrls?.length
        ? [...new Set([...(prev.policyUrls || []), ...opts.policyUrls])].slice(0, 12)
        : prev.policyUrls,
      lastSignupLikelihood: opts.formScore?.signupLikelihood ?? prev.lastSignupLikelihood,
      lastSuccessAt: opts.success ? Date.now() : prev.lastSuccessAt,
      lastFailureAt: opts.success ? prev.lastFailureAt : Date.now(),
      updatedAt: Date.now(),
    };
    await saveSiteProfileUnlockedForLockedCaller(next);
  });

  if (opts.success && opts.identityId) {
    await rememberIdentityForDomain(domain, opts.identityId);
  }
  if (opts.success && opts.addressId && opts.email) {
    await recordAddressAutofill(opts.addressId, opts.email, domain);
  }
  // Site rules: schedule auto-archive after N days when configured
  if (opts.success && opts.addressId) {
    try {
      const { scheduleArchiveFromRule } = await import('./site-rules.js');
      await scheduleArchiveFromRule(domain, opts.addressId, opts.email || undefined);
    } catch {
      /* optional */
    }
  }
}

/** Whether site memory prefers offering replay when credential exists. */
export async function shouldPreferReplay(domain: string): Promise<boolean> {
  return (await getSiteAutofillPreference(domain)).preferReplay;
}

export async function getSiteAutofillPreference(domain: string, forSignup = false) {
  const { executeStoredSiteRule, siteReuseRulesAfterSignup } = await import('./site-rules.js');
  const data = (await readAutomationStorage(['siteRules', 'siteProfiles']).catch(() => ({}))) as {
    siteRules?: unknown;
    siteProfiles?: Record<string, SiteProfile>;
  };
  const rules = (await isFeatureEnabled('automation'))
    ? await siteReuseRulesAfterSignup(domain, data.siteRules, forSignup)
    : undefined;
  const selected = (await executeStoredSiteRule(domain, rules, 'addressReuse'))?.rule;
  if (selected?.addressReuse)
    return {
      preferReplay: selected.addressReuse === 'replay',
      preferNewAddress: selected.addressReuse === 'generate',
    };
  const p = data.siteProfiles?.[normalizeDomain(domain)];
  const preferReplay =
    !p ||
    p.preferredMode === 'replay' ||
    (p.preferredMode !== 'generate' && p.successCount >= p.failureCount);
  return { preferReplay, preferNewAddress: false };
}

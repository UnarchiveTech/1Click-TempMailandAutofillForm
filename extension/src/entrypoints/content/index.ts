import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { detectSignupPage } from '@/features/intelligence/signup-page.js';
import type {
  SignupAttemptRef,
  SignupPageEvidence,
  SignupProgress,
} from '@/features/intelligence/signup-state.js';
import { websiteAutofillEnabledViaBg } from '@/utils/content/content-bg-bridge.js';
import { isTrustedContentScriptMessage } from '@/utils/content/content-message-guard.js';
import { detectHumanVerification } from './autofill/challenge-detector.js';
import {
  hasAuthOrFormSurfaceDeep,
  NO_SURFACE_REPLY_DELAY_MS,
  needsAutofillRuntime,
  nodeHasFormSurfaceShallow,
} from './content-frame-gate.js';
import { watchWebsiteAutofillShutdown } from './shared/website-autofill-lifecycle.js';

export { getDomainName, getRootDomain } from '@/utils/security/root-domain.js';
export {
  AUTH_PROBE_DEEP_SCAN_INTERVAL,
  hasAuthOrFormSurface,
  hasAuthOrFormSurfaceDeep,
  hasAuthSurface,
  isTabRelatedToOtp,
  restoreHistoryMethods,
} from './content-frame-gate.js';

const SHADOW_SURFACE_PROBE_MS = 8_000;
/** While the light DOM is static, one shadow walk per this many probe ticks. */
const SHADOW_PROBE_STATIC_EVERY = 8;

export default defineContentScript({
  registration: 'runtime',
  // Keep iframe support: controls must be positioned in the document that owns
  // each form. Empty frames start only this small gate until a form appears.
  allFrames: true,
  runAt: 'document_end',
  async main() {
    if (!(await websiteAutofillEnabledViaBg())) return;
    const isTopFrame = window.self === window.top;
    // The same for every copy of this script in a document, new after a reload.
    const page = performance.timeOrigin;
    let runtimeStarted = false;
    let runtimeLoading = false;
    let runtimeFailed = false;
    let retryCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let surfaceCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let observer: MutationObserver | null = null;
    let shadowProbeTimer: ReturnType<typeof setInterval> | null = null;
    /** Light-DOM mutation batches seen by the gate observer (any change at all). */
    let domMutationCount = 0;
    let probedMutationCount = -1;
    let staticProbeTicks = 0;
    let gateMessageListenerInstalled = false;
    let gateStopped = false;
    let reportingOutcome = false;
    let outcomeFinished = false;
    let outcomeAttempt: SignupAttemptRef | null = null;
    let unmatchedOutcomeLookups = 0;
    const reportedOutcomes = new Set<SignupProgress>();

    // The statically registered script can observe a confirmation page even
    // when scripting.executeScript lacks host permission for the full runtime.
    async function reportVisibleOutcome(evidence: SignupPageEvidence): Promise<void> {
      if (
        gateStopped ||
        outcomeFinished ||
        reportingOutcome ||
        (!evidence.failed && !evidence.accountCreated && evidence.emailVerification === 'unknown')
      )
        return;
      const progress: SignupProgress[] = evidence.failed
        ? ['failed']
        : [
            ...(evidence.accountCreated ? ['created' as const] : []),
            ...(evidence.emailVerification === 'pending' ? ['verification_pending' as const] : []),
            ...(evidence.emailVerification === 'confirmed' ? ['email_confirmed' as const] : []),
          ];
      if (
        progress.every((item) => reportedOutcomes.has(item)) ||
        (!outcomeAttempt && unmatchedOutcomeLookups >= 3)
      )
        return;
      if (outcomeAttempt && outcomeAttempt.expiresAt <= Date.now()) {
        outcomeFinished = true;
        return;
      }
      reportingOutcome = true;
      try {
        const privacy = (await browser.runtime.sendMessage({ type: 'getSitePrivacySettings' })) as
          { success?: boolean; settings?: { formScanning?: boolean } } | undefined;
        if (gateStopped || !privacy?.success || privacy.settings?.formScanning !== true) return;
        if (!outcomeAttempt?.submitted) {
          const response = (await browser.runtime.sendMessage({ type: 'getSignupAttempt' })) as
            { success?: boolean; attempt?: SignupAttemptRef } | undefined;
          outcomeAttempt = response?.success ? (response.attempt ?? null) : null;
          if (!outcomeAttempt) unmatchedOutcomeLookups += 1;
        }
        if (gateStopped || !outcomeAttempt?.submitted || outcomeAttempt.expiresAt <= Date.now())
          return;
        for (const item of progress) {
          if (gateStopped || reportedOutcomes.has(item)) continue;
          const response = (await browser.runtime.sendMessage({
            type: 'reportSignupProgress',
            attemptId: outcomeAttempt.id,
            progress: item,
          })) as { success?: boolean } | undefined;
          if (response?.success) {
            reportedOutcomes.add(item);
            if (item === 'email_confirmed') outcomeFinished = true;
          }
        }
      } catch (error) {
        console.error('[content] failed to report signup outcome', error);
      } finally {
        reportingOutcome = false;
      }
    }

    const handleGateMessage = (
      message: unknown,
      sender: { id?: string },
      sendResponse: (response: unknown) => void
    ): boolean => {
      if (!isTrustedContentScriptMessage(message, sender.id, browser.runtime.id)) return false;
      const runtimeMessage = message as { type?: string; gateProbe?: boolean };
      if (runtimeMessage.type !== 'checkFormDetected') return false;

      if (runtimeMessage.gateProbe !== true && runtimeStarted) return false;
      const formDetected = hasAuthOrFormSurfaceDeep();
      const reply = () =>
        sendResponse({
          formDetected,
          verificationRequired: detectHumanVerification().detected,
          gate: true,
        });
      // The broadcast's first reply wins for the whole tab. Without a surface,
      // only a frame-targeted probe is answered at once: child frames stay
      // silent and the top frame gives the frame that owns the form time.
      if (formDetected || runtimeMessage.gateProbe === true) {
        reply();
        if (formDetected) startRuntime();
        return false;
      }
      if (!isTopFrame) return false;
      setTimeout(reply, NO_SURFACE_REPLY_DELAY_MS);
      return true;
    };

    browser.runtime.onMessage.addListener(handleGateMessage);
    gateMessageListenerInstalled = true;

    const stopGate = () => {
      if (gateStopped) return;
      gateStopped = true;
      unwatchWebsiteAutofill();
      window.removeEventListener('pagehide', handlePageHide);
      outcomeAttempt = null;
      reportedOutcomes.clear();
      observer?.disconnect();
      observer = null;
      if (gateMessageListenerInstalled) {
        browser.runtime.onMessage.removeListener(handleGateMessage);
        gateMessageListenerInstalled = false;
      }
      if (shadowProbeTimer !== null) {
        clearInterval(shadowProbeTimer);
        shadowProbeTimer = null;
      }
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (surfaceCheckTimer !== null) {
        clearTimeout(surfaceCheckTimer);
        surfaceCheckTimer = null;
      }
      document.removeEventListener('focusin', handleFormFocus);
    };
    const unwatchWebsiteAutofill = watchWebsiteAutofillShutdown(stopGate);
    // Kept for Back/Forward means restored without re-injection: stay alive.
    const handlePageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) stopGate();
    };
    window.addEventListener('pagehide', handlePageHide);

    const scheduleRetry = () => {
      if (gateStopped || runtimeStarted || runtimeFailed || retryTimer !== null || retryCount >= 4)
        return;
      const delayMs = Math.min(1_000 * 2 ** retryCount, 8_000);
      retryCount += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        startRuntime();
      }, delayMs);
    };

    const startRuntime = () => {
      if (gateStopped || runtimeStarted || runtimeFailed || runtimeLoading) return;
      runtimeLoading = true;
      void (async () => {
        try {
          const response = (await browser.runtime.sendMessage({
            type: 'ensureContentRuntime',
            page,
          })) as { success?: boolean } | undefined;
          if (!response?.success) {
            throw new Error('Background did not confirm content runtime injection');
          }
          runtimeStarted = true;
          stopGate();
        } catch (error: unknown) {
          if (retryCount < 4) {
            scheduleRetry();
          } else {
            runtimeFailed = true;
            stopGate();
            console.error('[content] failed to load autofill runtime', error);
          }
        } finally {
          runtimeLoading = false;
        }
      })();
    };

    // The small gate handles top-frame session cleanup. Only a frame with an
    // auth/form surface needs the full runtime; same-origin and cross-origin
    // iframe forms still start it in the frame that owns their DOM.
    if (isTopFrame) {
      void (async () => {
        try {
          const response = (await browser.runtime.sendMessage({
            type: 'clearSessionCredentials',
          })) as { success?: boolean } | undefined;
          if (!response?.success) throw new Error('Background did not clear session credentials');
        } catch (error: unknown) {
          console.error('[content] failed to clear session credentials', error);
        }
      })();
    }

    // Signup outcome evidence belongs to the top-level page. An embedded
    // third-party frame must not be able to report a false success for the
    // tab's pending signup attempt.
    if (isTopFrame) {
      const evidence = detectSignupPage();
      void reportVisibleOutcome(evidence);
    }
    if (needsAutofillRuntime()) {
      startRuntime();
      return;
    }

    const root = document.documentElement;
    if (!root) {
      startRuntime();
      return;
    }

    observer = new MutationObserver((mutations) => {
      domMutationCount += 1;
      if (
        !mutations.some((mutation) =>
          Array.from(mutation.addedNodes).some(nodeHasFormSurfaceShallow)
        )
      )
        return;
      if (surfaceCheckTimer !== null) return;
      surfaceCheckTimer = setTimeout(() => {
        surfaceCheckTimer = null;
        if (needsAutofillRuntime()) startRuntime();
      }, 50);
    });
    observer.observe(root, { childList: true, subtree: true });

    // Focusing a late shadow-hosted field is user intent; do not make it wait
    // for the occasional idle-frame shadow probe.
    function handleFormFocus(): void {
      if (needsAutofillRuntime()) startRuntime();
    }
    document.addEventListener('focusin', handleFormFocus);

    // MutationObserver cannot see changes inside a shadow root attached to an
    // existing host. Keep the occasional probe in the top document, where it
    // also detects SPA signup outcomes. Every child frame still has mutation
    // and focus triggers, but should not run a permanent timer in ad/analytics
    // frames just because the content script is registered with allFrames.
    if (isTopFrame) {
      shadowProbeTimer = setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        const page = detectSignupPage();
        void reportVisibleOutcome(page);
        // A static light DOM cannot gain a new shadow host without a mutation, so
        // the walk could only still find a form rendered INSIDE an existing open
        // shadow root. Worth re-checking, but not every 8 s on a page that never
        // changes (each walk is ~5 ms on a 15 k-node document): back off to one
        // walk per SHADOW_PROBE_STATIC_EVERY ticks until the DOM moves again.
        if (domMutationCount === probedMutationCount) {
          staticProbeTicks += 1;
          if (staticProbeTicks % SHADOW_PROBE_STATIC_EVERY !== 0) return;
        } else {
          staticProbeTicks = 0;
        }
        probedMutationCount = domMutationCount;
        if (needsAutofillRuntime()) startRuntime();
      }, SHADOW_SURFACE_PROBE_MS);
    }
  },
});
